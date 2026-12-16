import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/roles";
import { originalKey, presignUpload } from "@/lib/storage";

const body = z.object({ fileName: z.string().min(1), mimeType: z.string().min(1), sizeBytes: z.number().int().positive() });

/** Starts a replacement upload. The new version becomes current once processed. */
export async function POST(req: Request, ctx: RouteContext<"/api/assets/[id]/versions">) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const { id } = await ctx.params;
  const asset = await prisma.asset.findUnique({ where: { id }, include: { versions: { orderBy: { versionNumber: "desc" }, take: 1 } } });
  if (!asset) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const allowed = asset.ownerId === session.user.id ? can(session.user.role, "asset.upload") : can(session.user.role, "rights.edit");
  if (!allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = body.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const n = (asset.versions[0]?.versionNumber ?? 0) + 1;
  const key = originalKey(id, n, parsed.data.fileName);
  const version = await prisma.assetVersion.create({
    data: {
      assetId: id, versionNumber: n, s3Key: key, originalName: parsed.data.fileName, mimeType: parsed.data.mimeType,
      sizeBytes: BigInt(parsed.data.sizeBytes), sha256: "pending", uploadedById: session.user.id,
    },
  });
  return NextResponse.json({ versionId: version.id, uploadUrl: await presignUpload(key, parsed.data.mimeType) });
}
