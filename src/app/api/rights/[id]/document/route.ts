import { getSession } from "@/lib/auth";
import { audit } from "@/lib/assets";
import { prisma } from "@/lib/db";
import { presignDownload } from "@/lib/storage";

export async function GET(req: Request, ctx: RouteContext<"/api/rights/[id]/document">) {
  const session = await getSession();
  if (!session) return new Response("Unauthorised", { status: 401 });
  const { id } = await ctx.params;
  const record = await prisma.rightsRecord.findUnique({ where: { id } });
  if (!record?.documentS3Key) return new Response("Not found", { status: 404 });
  await audit(session.user.id, "rights.document.view", "RightsRecord", id);
  return Response.redirect(new URL(await presignDownload(record.documentS3Key, record.documentS3Key.split("/").pop()), req.url), 302);
}
