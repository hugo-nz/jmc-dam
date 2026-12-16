import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { presignDownload } from "@/lib/storage";

/** Redirects to a short-lived link for a rendition (thumbnail by default, ?preset=web for previews). */
export async function GET(req: Request, ctx: RouteContext<"/api/assets/[id]/thumbnail">) {
  if (!(await getSession())) return new Response("Unauthorised", { status: 401 });
  const { id } = await ctx.params;
  const preset = new URL(req.url).searchParams.get("preset") ?? "thumbnail";
  const asset = await prisma.asset.findUnique({
    where: { id },
    include: { currentVersion: { include: { renditions: { where: { preset } } } } },
  });
  const key = asset?.currentVersion?.renditions[0]?.s3Key;
  if (!key) return new Response("No preview", { status: 404 });
  return Response.redirect(new URL(await presignDownload(key, undefined, 300), req.url), 302);
}
