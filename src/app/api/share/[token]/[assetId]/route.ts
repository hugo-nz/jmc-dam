import { audit } from "@/lib/assets";
import { loadGuestCollection } from "@/lib/guest";
import { presignDownload } from "@/lib/storage";

/** Guest access to web-size renditions only; originals never leave through guest links. */
export async function GET(req: Request, ctx: RouteContext<"/api/share/[token]/[assetId]">) {
  const { token, assetId } = await ctx.params;
  const data = await loadGuestCollection(token);
  const asset = data?.assets.find((a) => a.id === assetId);
  if (!data || !asset) return new Response("Not found", { status: 404 });
  const q = new URL(req.url).searchParams;
  const preset = q.get("preset") === "thumbnail" ? "thumbnail" : "web";
  const rendition = asset.currentVersion?.renditions.find((r) => r.preset === preset);
  if (!rendition) return new Response("No preview", { status: 404 });
  const download = q.get("download") === "1";
  if (download) await audit(null, "asset.guest_download", "Asset", assetId, undefined, { shareId: data.share.id });
  const name = download ? `${asset.title.replace(/[^\w]+/g, "-")}.jpg` : undefined;
  return Response.redirect(new URL(await presignDownload(rendition.s3Key, name), req.url), 302);
}
