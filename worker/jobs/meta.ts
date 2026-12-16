import { prisma } from "@/lib/db";
import { audit, shareStatusByChannel } from "@/lib/assets";
import { deleteAdImage, deleteAdVideo, listCreatives, metaAccount, uploadAdImage, uploadAdVideo } from "@/lib/meta";
import type { MetaPushJob, RemoveJob } from "@/lib/queue";
import { getObject, presignDownload } from "@/lib/storage";
import { upsertUsage } from "./usage";

/** Sends an approved asset to the Meta ad account library, if its rights cover paid social. */
export async function metaPush({ assetId }: MetaPushJob) {
  const asset = await prisma.asset.findUniqueOrThrow({
    where: { id: assetId },
    include: {
      currentVersion: { include: { renditions: true } },
      rights: { include: { rightsRecord: true, person: true } },
      distributions: { where: { platform: "META", status: "LIVE" } },
    },
  });
  const v = asset.currentVersion;
  if (!v) return;
  const check = shareStatusByChannel(asset.status, asset.rights).SOCIAL_PAID;
  if (!check.allowed) {
    console.log(`[meta.push] ${assetId} blocked`, check.reasons);
    return;
  }
  if (asset.distributions.some((d) => d.versionId === v.id)) return; // already there

  const account = metaAccount();
  const dist = await prisma.distribution.create({ data: { assetId, versionId: v.id, platform: "META", account, status: "PENDING" } });
  try {
    let result: { externalId: string; externalUrl: string | null };
    if (v.mimeType.startsWith("video/")) {
      result = await uploadAdVideo(await presignDownload(v.s3Key, undefined, 3600), asset.title);
    } else {
      const r = v.renditions.find((x) => x.preset === "meta-feed") ?? v.renditions.find((x) => x.preset === "web");
      result = await uploadAdImage(await getObject(r?.s3Key ?? v.s3Key), asset.title);
    }
    await prisma.distribution.update({ where: { id: dist.id }, data: { ...result, status: "LIVE", pushedAt: new Date() } });
    // Older versions in the library are superseded.
    for (const old of asset.distributions) await metaRemove({ distributionId: old.id, permanent: false });
    await audit(null, "distribution.push.meta", "Asset", assetId, undefined, result);
  } catch (e) {
    await prisma.distribution.update({ where: { id: dist.id }, data: { status: "FAILED", error: (e as Error).message } });
    throw e;
  }
}

export async function metaRemove({ distributionId }: RemoveJob) {
  const d = await prisma.distribution.findUniqueOrThrow({ where: { id: distributionId }, include: { version: true } });
  if (d.status === "LIVE" && d.externalId) {
    if (d.version.mimeType.startsWith("video/")) await deleteAdVideo(d.externalId);
    else await deleteAdImage(d.externalId);
  }
  await prisma.distribution.update({ where: { id: distributionId }, data: { status: "REMOVED", removedAt: new Date() } });
}

/** Nightly: match ad creatives to DAM assets by image hash and video ID. */
export async function scanMetaUsage() {
  const distributions = await prisma.distribution.findMany({
    where: { platform: "META", externalId: { not: null } },
    select: { id: true, assetId: true, externalId: true },
  });
  if (distributions.length === 0) return { found: 0 };
  let found = 0;
  for await (const c of listCreatives()) {
    const text = JSON.stringify(c.raw);
    for (const d of distributions) {
      if (text.includes(`"${d.externalId}"`)) {
        await upsertUsage({
          assetId: d.assetId, distributionId: d.id, locationType: "META_AD",
          locationRef: `meta:creative:${c.id}`, title: c.name ?? `Ad creative ${c.id}`, method: "META_SCAN",
        });
        found++;
      }
    }
  }
  return { found };
}
