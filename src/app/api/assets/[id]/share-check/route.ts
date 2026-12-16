import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { checkShare } from "@/lib/rights";

const channel = z.enum(["WEBSITE", "EMAIL", "SOCIAL_ORGANIC", "SOCIAL_PAID", "PRINT", "INTERNAL"]);

/** GET /api/assets/{id}/share-check?channel=EMAIL — explains whether and why an asset can be shared. */
export async function GET(req: Request, ctx: RouteContext<"/api/assets/[id]/share-check">) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  const { id } = await ctx.params;
  const parsed = channel.safeParse(new URL(req.url).searchParams.get("channel"));
  if (!parsed.success) return NextResponse.json({ error: "Unknown channel" }, { status: 400 });

  const asset = await prisma.asset.findUnique({
    where: { id },
    include: { rights: { include: { rightsRecord: true, person: true } } },
  });
  if (!asset) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const rights = asset.rights.map((ar) => ({ ...ar.rightsRecord, coversMinor: ar.person?.isMinor ?? false }));
  return NextResponse.json(checkShare({ status: asset.status, rights }, parsed.data));
}
