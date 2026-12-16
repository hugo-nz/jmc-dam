import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getBoss, QUEUES } from "@/lib/queue";
import { can } from "@/lib/roles";

const body = z.object({
  decision: z.enum(["APPROVED", "REJECTED", "CHANGES_REQUESTED"]),
  comment: z.string().max(2000).optional(),
});

/** Records a review decision. Approval queues the automatic HubSpot Files sync. */
export async function POST(req: Request, ctx: RouteContext<"/api/assets/[id]/approve">) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  if (!can(session.user.role, "asset.approve")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await ctx.params;
  const parsed = body.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const asset = await prisma.asset.findUnique({ where: { id } });
  if (!asset) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const status = parsed.data.decision === "APPROVED" ? "APPROVED" : "DRAFT";
  await prisma.$transaction([
    prisma.approval.create({
      data: { assetId: id, reviewerId: session.user.id, decision: parsed.data.decision, comment: parsed.data.comment },
    }),
    prisma.asset.update({ where: { id }, data: { status } }),
    prisma.auditLog.create({
      data: {
        userId: session.user.id, action: "asset.review", entity: "Asset", entityId: id,
        before: { status: asset.status }, after: { status },
      },
    }),
  ]);

  if (status === "APPROVED") await (await getBoss()).send(QUEUES.hubspotSync, { assetId: id });
  return NextResponse.json({ status });
}
