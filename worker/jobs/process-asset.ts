import { createHash } from "node:crypto";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import sharp from "sharp";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { s3 } from "@/lib/storage";
import type { ProcessAssetJob } from "@/lib/queue";

const IMAGE_PRESETS = [
  { preset: "thumbnail", width: 400, height: 400, fit: "inside" as const },
  { preset: "web", width: 2000, height: 2000, fit: "inside" as const },
  { preset: "meta-feed", width: 1080, height: 1080, fit: "cover" as const },
  { preset: "meta-story", width: 1080, height: 1920, fit: "cover" as const },
];

/** Fingerprint, read dimensions and build renditions for a new upload. */
export async function processAsset({ versionId }: ProcessAssetJob) {
  const version = await prisma.assetVersion.findUniqueOrThrow({ where: { id: versionId } });
  const obj = await s3().send(new GetObjectCommand({ Bucket: env().S3_BUCKET, Key: version.s3Key }));
  const buf = Buffer.from(await obj.Body!.transformToByteArray());
  const sha256 = createHash("sha256").update(buf).digest("hex");

  if (!version.mimeType.startsWith("image/")) {
    // TODO: video renditions with FFmpeg and metadata with ExifTool.
    await prisma.assetVersion.update({ where: { id: versionId }, data: { sha256 } });
    return;
  }

  const meta = await sharp(buf).metadata();
  for (const p of IMAGE_PRESETS) {
    // Re-encoding strips EXIF, including GPS location, from shared renditions.
    const out = await sharp(buf).rotate().resize(p.width, p.height, { fit: p.fit }).jpeg({ quality: 85 }).toBuffer();
    const key = `renditions/${version.assetId}/${versionId}/${p.preset}.jpg`;
    await s3().send(new PutObjectCommand({ Bucket: env().S3_BUCKET, Key: key, Body: out, ContentType: "image/jpeg" }));
    await prisma.rendition.upsert({
      where: { versionId_preset: { versionId, preset: p.preset } },
      create: { versionId, preset: p.preset, s3Key: key, mimeType: "image/jpeg" },
      update: { s3Key: key },
    });
  }

  await prisma.assetVersion.update({
    where: { id: versionId },
    data: { sha256, width: meta.width, height: meta.height, perceptualHash: await averageHash(buf) },
  });
}

/** 64-bit average hash: finds resized or recompressed copies during usage scans. */
export async function averageHash(buf: Buffer): Promise<string> {
  const px = await sharp(buf).greyscale().resize(8, 8, { fit: "fill" }).raw().toBuffer();
  const mean = px.reduce((a, b) => a + b, 0) / px.length;
  let bits = 0n;
  for (const v of px) bits = (bits << 1n) | (v >= mean ? 1n : 0n);
  return bits.toString(16).padStart(16, "0");
}
