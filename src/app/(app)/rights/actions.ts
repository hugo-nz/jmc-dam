"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/assets";
import { prisma } from "@/lib/db";
import { expireAsset } from "@/lib/enforcement";
import { requireUser } from "@/lib/session";
import { documentKey, putObject } from "@/lib/storage";
import type { Channel, RightsType } from "@/generated/prisma/enums";

const CHANNELS = ["WEBSITE", "EMAIL", "SOCIAL_ORGANIC", "SOCIAL_PAID", "PRINT", "INTERNAL"] as const;

const schema = z.object({
  type: z.enum(["MODEL_RELEASE", "LOCATION_RELEASE", "LICENCE", "CONSENT_FORM", "MUSIC_LICENCE", "OTHER"]),
  holder: z.string().trim().min(1).max(200),
  startDate: z.coerce.date(),
  expiryDate: z.union([z.literal(""), z.coerce.date()]).optional(),
  territories: z.string().trim().max(500).optional(),
  permittedUses: z.string().trim().max(2000).optional(),
  restrictions: z.string().trim().max(2000).optional(),
});

function parse(form: FormData) {
  const data = schema.parse({
    type: form.get("type"),
    holder: form.get("holder"),
    startDate: form.get("startDate"),
    expiryDate: form.get("expiryDate") ?? "",
    territories: form.get("territories") ?? undefined,
    permittedUses: form.get("permittedUses") ?? undefined,
    restrictions: form.get("restrictions") ?? undefined,
  });
  const channels = form.getAll("channels").map(String).filter((c): c is Channel => (CHANNELS as readonly string[]).includes(c));
  return {
    type: data.type as RightsType,
    holder: data.holder,
    startDate: data.startDate,
    expiryDate: data.expiryDate instanceof Date ? data.expiryDate : null,
    permittedChannels: channels,
    territories: (data.territories || "Worldwide").split(",").map((t) => t.trim()).filter(Boolean),
    permittedUses: data.permittedUses || null,
    restrictions: data.restrictions || null,
    guardianSigned: form.get("guardianSigned") === "on",
  };
}

async function storeDocument(form: FormData) {
  const file = form.get("document");
  if (!(file instanceof File) || file.size === 0) return undefined;
  if (file.size > 25 * 1048576) throw new Error("Documents must be under 25 MB");
  const key = documentKey(randomUUID(), file.name);
  await putObject(key, Buffer.from(await file.arrayBuffer()), file.type || "application/pdf");
  return key;
}

export async function createRights(form: FormData) {
  const user = await requireUser("rights.edit");
  const data = parse(form);
  const documentS3Key = await storeDocument(form);
  const record = await prisma.rightsRecord.create({ data: { ...data, documentS3Key } });

  const personId = String(form.get("personId") ?? "") || null;
  if (personId) {
    await prisma.consentEvent.create({ data: { personId, rightsRecordId: record.id, action: "GRANTED", recordedById: user.id, evidenceS3Key: documentS3Key } });
  }
  const assetId = String(form.get("assetId") ?? "");
  if (assetId) {
    await prisma.assetRight.create({ data: { assetId, rightsRecordId: record.id, personId } });
  }
  await audit(user.id, "rights.create", "RightsRecord", record.id, undefined, { ...data, assetId, personId });
  redirect(assetId ? `/assets/${assetId}` : `/rights/${record.id}`);
}

export async function updateRights(id: string, form: FormData) {
  const user = await requireUser("rights.edit");
  const before = await prisma.rightsRecord.findUniqueOrThrow({ where: { id } });
  const data = parse(form);
  const documentS3Key = (await storeDocument(form)) ?? before.documentS3Key;
  await prisma.rightsRecord.update({ where: { id }, data: { ...data, documentS3Key } });
  const people = await prisma.assetRight.findMany({ where: { rightsRecordId: id, personId: { not: null } }, select: { personId: true }, distinct: ["personId"] });
  for (const p of people) {
    await prisma.consentEvent.create({ data: { personId: p.personId!, rightsRecordId: id, action: "AMENDED", recordedById: user.id, evidenceS3Key: documentS3Key } });
  }
  await audit(user.id, "rights.update", "RightsRecord", id, before, data);
  refresh();
}

/** Consent withdrawn: takes every linked asset out of circulation immediately. */
export async function withdrawConsent(id: string, form: FormData) {
  const user = await requireUser("rights.edit");
  const note = String(form.get("note") ?? "").trim() || null;
  const record = await prisma.rightsRecord.update({
    where: { id },
    data: { withdrawnAt: new Date() },
    include: { assets: true },
  });
  const personIds = [...new Set(record.assets.map((a) => a.personId).filter((p): p is string => Boolean(p)))];
  for (const personId of personIds) {
    await prisma.consentEvent.create({ data: { personId, rightsRecordId: id, action: "WITHDRAWN", recordedById: user.id, note } });
  }
  for (const { assetId } of record.assets) await expireAsset(assetId, "consent_withdrawn", user.id);
  await audit(user.id, "rights.withdraw", "RightsRecord", id, undefined, { note, assets: record.assets.length });
  refresh();
}

export async function createPerson(form: FormData) {
  const user = await requireUser("rights.edit");
  const data = z
    .object({
      name: z.string().trim().min(1).max(200),
      relationship: z.enum(["STUDENT", "STAFF", "TALENT", "PUBLIC"]),
      studentId: z.string().trim().max(50).optional(),
      email: z.union([z.literal(""), z.string().email()]).optional(),
      phone: z.string().trim().max(50).optional(),
    })
    .parse({
      name: form.get("name"),
      relationship: form.get("relationship"),
      studentId: form.get("studentId") || undefined,
      email: form.get("email") ?? "",
      phone: form.get("phone") || undefined,
    });
  const person = await prisma.person.create({
    data: { ...data, email: data.email || null, isMinor: form.get("isMinor") === "on" },
  });
  await audit(user.id, "person.create", "Person", person.id);
  redirect(`/people/${person.id}`);
}
