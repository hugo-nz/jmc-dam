"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/assets";
import { prisma } from "@/lib/db";
import { getBoss, QUEUES } from "@/lib/queue";
import { requireUser } from "@/lib/session";
import { can } from "@/lib/roles";
import type { AssetStatus, UsageLocation } from "@/generated/prisma/enums";

async function editable(assetId: string) {
  const user = await requireUser();
  const asset = await prisma.asset.findUniqueOrThrow({ where: { id: assetId } });
  const ok = asset.ownerId === user.id ? can(user.role, "asset.upload") : can(user.role, "rights.edit");
  if (!ok) throw new Error("You can't edit this asset");
  return { user, asset };
}

export async function updateDetails(assetId: string, form: FormData) {
  const { user, asset } = await editable(assetId);
  const data = z
    .object({
      title: z.string().trim().min(1).max(200),
      description: z.string().trim().max(5000).optional(),
      campus: z.string().trim().max(100).optional(),
      course: z.string().trim().max(200).optional(),
    })
    .parse(Object.fromEntries(["title", "description", "campus", "course"].map((k) => [k, form.get(k) ?? undefined])));
  await prisma.asset.update({
    where: { id: assetId },
    data: { ...data, description: data.description || null, campus: data.campus || null, course: data.course || null },
  });
  const fields = await prisma.metadataField.findMany();
  for (const f of fields) {
    const v = String(form.get(`meta:${f.id}`) ?? "").trim();
    if (v) {
      await prisma.assetMetadata.upsert({
        where: { assetId_fieldId: { assetId, fieldId: f.id } },
        create: { assetId, fieldId: f.id, value: v },
        update: { value: v },
      });
    } else {
      await prisma.assetMetadata.deleteMany({ where: { assetId, fieldId: f.id } });
    }
  }
  await audit(user.id, "asset.update", "Asset", assetId, { title: asset.title }, data);
  refresh();
}

export async function addTag(assetId: string, form: FormData) {
  await editable(assetId);
  const name = String(form.get("name") ?? "").trim().toLowerCase();
  const vocabulary = String(form.get("vocabulary") ?? "general").trim().toLowerCase() || "general";
  if (!name) return;
  const tag = await prisma.tag.upsert({
    where: { vocabulary_name: { vocabulary, name } },
    create: { vocabulary, name },
    update: {},
  });
  await prisma.assetTag.upsert({
    where: { assetId_tagId: { assetId, tagId: tag.id } },
    create: { assetId, tagId: tag.id },
    update: {},
  });
  refresh();
}

export async function removeTag(assetId: string, tagId: string) {
  await editable(assetId);
  await prisma.assetTag.deleteMany({ where: { assetId, tagId } });
  refresh();
}

const TRANSITIONS: Record<string, { to: AssetStatus; capability: "asset.upload" | "asset.approve" }> = {
  submit: { to: "IN_REVIEW", capability: "asset.upload" },
  approve: { to: "APPROVED", capability: "asset.approve" },
  reject: { to: "DRAFT", capability: "asset.approve" },
  restrict: { to: "RESTRICTED", capability: "asset.approve" },
  archive: { to: "ARCHIVED", capability: "asset.approve" },
  restore: { to: "DRAFT", capability: "asset.approve" },
};

export async function changeStatus(assetId: string, action: string, form: FormData) {
  const t = TRANSITIONS[action];
  if (!t) throw new Error("Unknown action");
  const user = await requireUser(t.capability);
  const asset = await prisma.asset.findUniqueOrThrow({ where: { id: assetId }, include: { distributions: { where: { status: "LIVE" } } } });
  const comment = String(form.get("comment") ?? "").trim() || undefined;

  await prisma.$transaction(async (tx) => {
    await tx.asset.update({ where: { id: assetId }, data: { status: t.to } });
    if (action === "approve" || action === "reject") {
      await tx.approval.create({
        data: { assetId, reviewerId: user.id, decision: action === "approve" ? "APPROVED" : "CHANGES_REQUESTED", comment },
      });
    }
  });
  await audit(user.id, `asset.${action}`, "Asset", assetId, { status: asset.status }, { status: t.to, comment });

  const boss = await getBoss();
  if (t.to === "APPROVED") await boss.send(QUEUES.hubspotSync, { assetId });
  if (t.to === "RESTRICTED" || t.to === "ARCHIVED") {
    for (const d of asset.distributions) {
      await boss.send(d.platform === "HUBSPOT" ? QUEUES.hubspotRemove : QUEUES.metaRemove, { distributionId: d.id, permanent: false });
    }
  }
  refresh();
}

export async function attachRights(assetId: string, form: FormData) {
  const user = await requireUser("rights.edit");
  const rightsRecordId = String(form.get("rightsRecordId") ?? "");
  const personId = String(form.get("personId") ?? "") || null;
  if (!rightsRecordId) return;
  await prisma.assetRight.upsert({
    where: { assetId_rightsRecordId: { assetId, rightsRecordId } },
    create: { assetId, rightsRecordId, personId },
    update: { personId },
  });
  await audit(user.id, "rights.attach", "Asset", assetId, undefined, { rightsRecordId, personId });
  refresh();
}

export async function detachRights(assetId: string, rightsRecordId: string) {
  const user = await requireUser("rights.edit");
  await prisma.assetRight.deleteMany({ where: { assetId, rightsRecordId } });
  await audit(user.id, "rights.detach", "Asset", assetId, { rightsRecordId });
  refresh();
}

export async function addToCollection(assetId: string, form: FormData) {
  await requireUser();
  const collectionId = String(form.get("collectionId") ?? "");
  if (!collectionId) return;
  await prisma.collectionAsset.upsert({
    where: { collectionId_assetId: { collectionId, assetId } },
    create: { collectionId, assetId },
    update: {},
  });
  refresh();
}

export async function recordUsage(assetId: string, form: FormData) {
  const user = await requireUser("usage.record");
  const data = z
    .object({
      locationType: z.enum(["WEB_PAGE", "LANDING_PAGE", "BLOG_POST", "MARKETING_EMAIL", "META_AD", "SOCIAL_POST", "OFFLINE"]),
      locationRef: z.string().trim().min(1).max(1000),
      title: z.string().trim().max(200).optional(),
      note: z.string().trim().max(1000).optional(),
    })
    .parse(Object.fromEntries(["locationType", "locationRef", "title", "note"].map((k) => [k, form.get(k) || undefined])));
  await prisma.usage.upsert({
    where: { assetId_locationType_locationRef: { assetId, locationType: data.locationType as UsageLocation, locationRef: data.locationRef } },
    create: { assetId, ...data, method: "MANUAL", recordedById: user.id },
    update: { lastSeenAt: new Date(), removedAt: null, title: data.title, note: data.note },
  });
  refresh();
}

export async function markUsageRemoved(usageId: string) {
  await requireUser("usage.record");
  await prisma.usage.update({ where: { id: usageId }, data: { removedAt: new Date() } });
  refresh();
}

export async function pushToPlatform(assetId: string, platform: "HUBSPOT" | "META") {
  const user = await requireUser("asset.share");
  const boss = await getBoss();
  await boss.send(platform === "HUBSPOT" ? QUEUES.hubspotSync : QUEUES.metaPush, { assetId });
  await audit(user.id, `distribution.request.${platform.toLowerCase()}`, "Asset", assetId);
  refresh();
}
