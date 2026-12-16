import { z } from "zod";
import { getSession } from "@/lib/auth";
import { audit, shareStatusByChannel } from "@/lib/assets";
import { prisma } from "@/lib/db";
import { presignDownload } from "@/lib/storage";

const channel = z.enum(["WEBSITE", "EMAIL", "SOCIAL_ORGANIC", "SOCIAL_PAID", "PRINT", "INTERNAL"]);

/**
 * GET /api/assets/{id}/download?channel=PRINT[&preset=web]
 * Downloads are only allowed for a channel the asset's rights permit, and are audited.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/assets/[id]/download">) {
  const session = await getSession();
  if (!session) return new Response("Unauthorised", { status: 401 });
  const { id } = await ctx.params;
  const q = new URL(req.url).searchParams;
  const ch = channel.safeParse(q.get("channel"));
  if (!ch.success) return new Response("Choose a channel", { status: 400 });

  const asset = await prisma.asset.findUnique({
    where: { id },
    include: {
      currentVersion: { include: { renditions: true } },
      rights: { include: { rightsRecord: true, person: true } },
    },
  });
  if (!asset?.currentVersion) return new Response("Not found", { status: 404 });

  const check = shareStatusByChannel(asset.status, asset.rights)[ch.data];
  if (!check.allowed) return Response.json(check, { status: 403 });

  const preset = q.get("preset");
  const rendition = preset ? asset.currentVersion.renditions.find((r) => r.preset === preset) : undefined;
  const key = rendition?.s3Key ?? asset.currentVersion.s3Key;
  const name = rendition ? asset.currentVersion.originalName.replace(/\.\w+$/, `-${preset}.jpg`) : asset.currentVersion.originalName;

  await audit(session.user.id, "asset.download", "Asset", id, undefined, { channel: ch.data, preset: preset ?? "original" });
  return Response.redirect(new URL(await presignDownload(key, name), req.url), 302);
}
