import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getBoss, QUEUES } from "@/lib/queue";

/** Called by the browser once its direct S3 upload finishes; queues processing. */
export async function POST(_req: Request, ctx: RouteContext<"/api/uploads/[versionId]/complete">) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  const { versionId } = await ctx.params;
  const version = await prisma.assetVersion.findUnique({ where: { id: versionId } });
  if (!version || version.uploadedById !== session.user.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  await (await getBoss()).send(QUEUES.processAsset, { versionId });
  return NextResponse.json({ queued: true });
}
