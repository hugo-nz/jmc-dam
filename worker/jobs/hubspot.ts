import { prisma } from "@/lib/db";
import { deleteFile, replaceFile, uploadFile } from "@/lib/hubspot";
import { checkShare } from "@/lib/rights";
import { getObject } from "@/lib/storage";
import type { HubspotRemoveJob, HubspotSyncJob } from "@/lib/queue";

const PORTAL = "default";

/**
 * Runs when an asset is approved or gets a new version. The website runs on
 * HubSpot, so approved assets sync to HubSpot Files automatically when their
 * rights permit website or email use.
 */
export async function hubspotSync({ assetId }: HubspotSyncJob) {
  const asset = await prisma.asset.findUniqueOrThrow({
    where: { id: assetId },
    include: {
      currentVersion: { include: { renditions: true } },
      rights: { include: { rightsRecord: true, person: true } },
      distributions: { where: { platform: "HUBSPOT", status: "LIVE" } },
    },
  });
  const version = asset.currentVersion;
  if (!version) return;

  const rights = asset.rights.map((ar) => ({
    ...ar.rightsRecord,
    coversMinor: ar.person?.isMinor ?? false,
  }));
  const web = checkShare({ status: asset.status, rights }, "WEBSITE");
  const email = checkShare({ status: asset.status, rights }, "EMAIL");
  if (!web.allowed && !email.allowed) {
    console.log(`[hubspot.sync] ${assetId} not shareable`, web.reasons);
    return;
  }

  const rendition = version.renditions.find((r) => r.preset === "web");
  const key = rendition?.s3Key ?? version.s3Key;
  const blob = new Blob([new Uint8Array(await getObject(key))], { type: rendition?.mimeType ?? version.mimeType });
  const fileName = rendition ? version.originalName.replace(/\.\w+$/, ".jpg") : version.originalName;

  const live = asset.distributions[0];
  if (live?.externalId) {
    const file = await replaceFile(live.externalId, blob, fileName);
    await prisma.distribution.update({
      where: { id: live.id },
      data: { versionId: version.id, externalUrl: file.url, pushedAt: new Date() },
    });
    return;
  }

  try {
    const file = await uploadFile(blob, fileName);
    await prisma.distribution.create({
      data: {
        assetId, versionId: version.id, platform: "HUBSPOT", account: PORTAL,
        externalId: file.id, externalUrl: file.url, status: "LIVE", pushedAt: new Date(),
      },
    });
  } catch (e) {
    await prisma.distribution.create({
      data: { assetId, versionId: version.id, platform: "HUBSPOT", account: PORTAL, status: "FAILED", error: (e as Error).message },
    });
    throw e;
  }
}

export async function hubspotRemove({ distributionId, permanent }: HubspotRemoveJob) {
  const d = await prisma.distribution.findUniqueOrThrow({ where: { id: distributionId } });
  if (d.externalId && d.status === "LIVE") await deleteFile(d.externalId, permanent);
  await prisma.distribution.update({
    where: { id: distributionId },
    data: { status: "REMOVED", removedAt: new Date() },
  });
}
