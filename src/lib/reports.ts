import { prisma } from "./db";

/** The compliance picture rights managers review monthly (and on demand). */
export async function complianceReport(now = new Date()) {
  const in90 = new Date(now.getTime() + 90 * 86400000);
  const [noRights, expiring, takenDownStillUsed, failedSyncs, statusCounts, usageCounts] = await Promise.all([
    prisma.asset.findMany({
      where: { rights: { none: {} }, status: { notIn: ["ARCHIVED"] } },
      orderBy: { createdAt: "desc" },
      include: { owner: true },
    }),
    prisma.rightsRecord.findMany({
      where: { withdrawnAt: null, expiryDate: { gt: now, lte: in90 } },
      orderBy: { expiryDate: "asc" },
      include: { assets: { include: { asset: { include: { _count: { select: { usages: { where: { removedAt: null } } } } } } } } },
    }),
    prisma.usage.findMany({
      where: { removedAt: null, asset: { status: "EXPIRED" } },
      include: { asset: true },
      orderBy: { lastSeenAt: "desc" },
    }),
    prisma.distribution.findMany({ where: { status: "FAILED" }, include: { asset: true }, orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.asset.groupBy({ by: ["status"], _count: true }),
    prisma.usage.groupBy({ by: ["locationType"], where: { removedAt: null }, _count: true }),
  ]);
  return { noRights, expiring, takenDownStillUsed, failedSyncs, statusCounts, usageCounts };
}

function csvCell(v: unknown) {
  const s = v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: Record<string, unknown>[]) {
  if (rows.length === 0) return "";
  const cols = Object.keys(rows[0]);
  return [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n");
}
