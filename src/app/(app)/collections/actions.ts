"use server";

import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { can } from "@/lib/roles";

export async function createCollection(form: FormData) {
  const user = await requireUser();
  const data = z.object({ name: z.string().trim().min(1).max(120), description: z.string().trim().max(1000).optional() })
    .parse({ name: form.get("name"), description: form.get("description") || undefined });
  const c = await prisma.collection.create({ data: { ...data, ownerId: user.id } });
  redirect(`/collections/${c.id}`);
}

async function owned(id: string) {
  const user = await requireUser();
  const c = await prisma.collection.findUniqueOrThrow({ where: { id } });
  if (c.ownerId !== user.id && !can(user.role, "rights.edit")) throw new Error("Not your collection");
  return user;
}

export async function removeFromCollection(collectionId: string, assetId: string) {
  await owned(collectionId);
  await prisma.collectionAsset.deleteMany({ where: { collectionId, assetId } });
  refresh();
}

export async function createShareLink(collectionId: string, form: FormData) {
  const user = await owned(collectionId);
  if (!can(user.role, "asset.share")) throw new Error("Only publishers can create guest links");
  const days = Math.min(90, Math.max(1, Number(form.get("days") ?? 14)));
  await prisma.collectionShare.create({
    data: {
      collectionId,
      token: randomBytes(24).toString("base64url"),
      label: String(form.get("label") ?? "").trim() || null,
      expiresAt: new Date(Date.now() + days * 86400000),
      createdById: user.id,
    },
  });
  refresh();
}

export async function revokeShareLink(collectionId: string, shareId: string) {
  await owned(collectionId);
  await prisma.collectionShare.update({ where: { id: shareId }, data: { revokedAt: new Date() } });
  refresh();
}
