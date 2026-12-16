import { createHash } from "node:crypto";
import sharp, { type Metadata } from "sharp";
import { prisma } from "@/lib/db";
import { getObject, putObject } from "@/lib/storage";
import { getBoss, QUEUES, type ProcessAssetJob } from "@/lib/queue";

const IMAGE_PRESETS = [
  { preset: "thumbnail", width: 400, height: 400, fit: "inside" as const },
  { preset: "web", width: 2000, height: 2000, fit: "inside" as const },
  { preset: "meta-feed", width: 1080, height: 1080, fit: "cover" as const },
  { preset: "meta-story", width: 1080, height: 1920, fit: "cover" as const },
];

/** Fingerprint, read dimensions and build renditions for a new upload. */
export async function processAsset({ versionId }: ProcessAssetJob) {
  const version = await prisma.assetVersion.findUniqueOrThrow({ where: { id: versionId } });
  const buf = await getObject(version.s3Key);
  const sha256 = createHash("sha256").update(buf).digest("hex");

  if (!version.mimeType.startsWith("image/")) {
    // TODO: video renditions with FFmpeg and metadata with ExifTool.
    await prisma.assetVersion.update({ where: { id: versionId }, data: { sha256 } });
    await makeCurrent(version.assetId, versionId);
    return;
  }

  const meta = await sharp(buf).metadata();
  for (const p of IMAGE_PRESETS) {
    // Re-encoding strips EXIF, including GPS location, from shared renditions.
    const out = await sharp(buf).rotate().resize(p.width, p.height, { fit: p.fit }).jpeg({ quality: 85 }).toBuffer();
    const key = `renditions/${version.assetId}/${versionId}/${p.preset}.jpg`;
    await putObject(key, out, "image/jpeg");
    await prisma.rendition.upsert({
      where: { versionId_preset: { versionId, preset: p.preset } },
      create: { versionId, preset: p.preset, s3Key: key, mimeType: "image/jpeg" },
      update: { s3Key: key },
    });
  }

  await prisma.assetVersion.update({
    where: { id: versionId },
    data: { sha256, width: meta.width, height: meta.height, perceptualHash: await averageHash(buf), extracted: exifSummary(meta) },
  });
  await makeCurrent(version.assetId, versionId);
}

/** Point the asset at its newest version and, if approved, refresh the HubSpot copy in place. */
async function makeCurrent(assetId: string, versionId: string) {
  const asset = await prisma.asset.update({ where: { id: assetId }, data: { currentVersionId: versionId } });
  if (asset.status === "APPROVED") await (await getBoss()).send(QUEUES.hubspotSync, { assetId });
}

function exifSummary(meta: Metadata) {
  return {
    format: meta.format ?? null,
    space: meta.space ?? null,
    density: meta.density ?? null,
    hasExif: Boolean(meta.exif),
    hasGps: Boolean(meta.exif && meta.exif.includes(Buffer.from("GPS"))),
    orientation: meta.orientation ?? null,
  };
}

/** 64-bit average hash: finds resized or recompressed copies during usage scans. */
export async function averageHash(buf: Buffer): Promise<string> {
  const px = await sharp(buf).greyscale().resize(8, 8, { fit: "fill" }).raw().toBuffer();
  const mean = px.reduce((a, b) => a + b, 0) / px.length;
  let bits = 0n;
  for (const v of px) bits = (bits << 1n) | (v >= mean ? 1n : 0n);
  return bits.toString(16).padStart(16, "0");
}
