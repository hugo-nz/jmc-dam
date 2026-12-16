"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/assets";
import { prisma } from "@/lib/db";
import { getBoss, QUEUES } from "@/lib/queue";
import { requireUser } from "@/lib/session";

const ROLES = ["ADMIN", "RIGHTS_MANAGER", "PUBLISHER", "CONTRIBUTOR", "VIEWER"] as const;

export async function setUserRole(userId: string, form: FormData) {
  const admin = await requireUser("admin.settings");
  const role = z.enum(ROLES).parse(form.get("role"));
  const active = form.get("active") === "on";
  if (userId === admin.id && (role !== "ADMIN" || !active)) throw new Error("You can't remove your own admin access");
  const before = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  await prisma.user.update({ where: { id: userId }, data: { role, active } });
  await audit(admin.id, "user.update", "User", userId, { role: before.role, active: before.active }, { role, active });
  refresh();
}

export async function createField(form: FormData) {
  const admin = await requireUser("admin.settings");
  const data = z
    .object({ name: z.string().trim().min(1).max(80), type: z.enum(["TEXT", "DATE", "NUMBER", "LIST", "PERSON"]), options: z.string().optional() })
    .parse({ name: form.get("name"), type: form.get("type"), options: form.get("options") || undefined });
  const field = await prisma.metadataField.create({
    data: {
      name: data.name,
      type: data.type,
      options: data.type === "LIST" ? (data.options ?? "").split(",").map((o) => o.trim()).filter(Boolean) : [],
      required: form.get("required") === "on",
    },
  });
  await audit(admin.id, "metadata_field.create", "MetadataField", field.id, undefined, data);
  refresh();
}

export async function deleteField(id: string) {
  const admin = await requireUser("admin.settings");
  await prisma.metadataField.delete({ where: { id } });
  await audit(admin.id, "metadata_field.delete", "MetadataField", id);
  refresh();
}

const JOBS = {
  hubspotScan: QUEUES.usageScanHubspot,
  metaScan: QUEUES.usageScanMeta,
  expiry: QUEUES.rightsExpiry,
} as const;

export async function runJob(job: keyof typeof JOBS) {
  const admin = await requireUser("admin.settings");
  await (await getBoss()).send(JOBS[job], {});
  await audit(admin.id, "job.run", "Job", JOBS[job]);
  refresh();
}
