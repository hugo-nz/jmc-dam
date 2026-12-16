import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/roles";
import { originalKey, presignUpload } from "@/lib/storage";

const body = z.object({
  title: z.string().min(1).max(200),
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  sizeBytes: z.number().int().positive(),
});

function typeFor(mime: string) {
  if (mime.startsWith("image/")) return "IMAGE" as const;
  if (mime.startsWith("video/")) return "VIDEO" as const;
  if (mime.startsWith("audio/")) return "AUDIO" as const;
  if (mime === "application/pdf" || mime.startsWith("text/")) return "DOCUMENT" as const;
  return "OTHER" as const;
}

/** Creates a draft asset and returns a signed URL for a direct browser-to-S3 upload. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  if (!can(session.user.role, "asset.upload")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = body.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const { title, fileName, mimeType, sizeBytes } = parsed.data;

  const asset = await prisma.asset.create({
    data: { title, type: typeFor(mimeType), ownerId: session.user.id },
  });
  const key = originalKey(asset.id, 1, fileName);
  const version = await prisma.assetVersion.create({
    data: {
      assetId: asset.id, versionNumber: 1, s3Key: key, originalName: fileName,
      mimeType, sizeBytes: BigInt(sizeBytes), sha256: "pending", uploadedById: session.user.id,
    },
  });
  await prisma.asset.update({ where: { id: asset.id }, data: { currentVersionId: version.id } });

  const uploadUrl = await presignUpload(key, mimeType);
  // The client calls POST /api/uploads/{versionId}/complete after the PUT, which queues processing.
  return NextResponse.json({ assetId: asset.id, versionId: version.id, uploadUrl });
}
