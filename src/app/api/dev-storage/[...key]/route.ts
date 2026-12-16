// Development-only stand-in for S3 signed URLs (STORAGE_DRIVER=local).
import { getObject, localContentType, putObject, safeName, verifyLocalSignature } from "@/lib/storage";

function enabled() {
  return process.env.STORAGE_DRIVER === "local" && process.env.NODE_ENV !== "production";
}

export async function GET(req: Request, ctx: RouteContext<"/api/dev-storage/[...key]">) {
  if (!enabled()) return new Response("Not found", { status: 404 });
  const key = (await ctx.params).key.join("/");
  const q = new URL(req.url).searchParams;
  if (!verifyLocalSignature("GET", key, q.get("expires") ?? "", q.get("sig") ?? "")) {
    return new Response("Forbidden", { status: 403 });
  }
  try {
    const body = await getObject(key);
    const headers: Record<string, string> = { "Content-Type": await localContentType(key) };
    const download = q.get("download");
    if (download) headers["Content-Disposition"] = `attachment; filename="${safeName(download)}"`;
    return new Response(new Uint8Array(body), { headers });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

export async function PUT(req: Request, ctx: RouteContext<"/api/dev-storage/[...key]">) {
  if (!enabled()) return new Response("Not found", { status: 404 });
  const key = (await ctx.params).key.join("/");
  const q = new URL(req.url).searchParams;
  if (!verifyLocalSignature("PUT", key, q.get("expires") ?? "", q.get("sig") ?? "")) {
    return new Response("Forbidden", { status: 403 });
  }
  await putObject(key, Buffer.from(await req.arrayBuffer()), req.headers.get("content-type") ?? "application/octet-stream");
  return new Response(null, { status: 200 });
}
