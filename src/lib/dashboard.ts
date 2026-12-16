import { prisma } from "./db";

export async function getDashboard(now = new Date()) {
  const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const [assets, expiringSoon] = await Promise.all([
    prisma.asset.findMany({
      orderBy: { updatedAt: "desc" },
      take: 50,
      include: { _count: { select: { usages: true } } },
    }),
    prisma.rightsRecord.count({
      where: { withdrawnAt: null, expiryDate: { gt: now, lte: in30Days } },
    }),
  ]);
  return { assets, expiringSoon };
}
