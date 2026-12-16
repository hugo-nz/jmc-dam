import { prisma } from "@/lib/db";
import { getBoss, QUEUES } from "@/lib/queue";
import { EXPIRY_WARNING_DAYS } from "@/lib/rights";

const DAY = 24 * 60 * 60 * 1000;

/**
 * Nightly: expire assets whose rights lapsed or consent was withdrawn, pull
 * their copies from HubSpot, and warn owners ahead of upcoming expiries.
 */
export async function rightsExpiry(now = new Date()) {
  const boss = await getBoss();

  const lapsed = await prisma.asset.findMany({
    where: {
      status: { in: ["APPROVED", "IN_REVIEW", "RESTRICTED"] },
      rights: {
        some: {
          rightsRecord: { OR: [{ expiryDate: { lte: now } }, { withdrawnAt: { lte: now } }] },
        },
      },
    },
    include: {
      distributions: { where: { status: "LIVE" } },
      rights: { include: { rightsRecord: true } },
    },
  });

  for (const asset of lapsed) {
    const withdrawn = asset.rights.some((r) => r.rightsRecord.withdrawnAt && r.rightsRecord.withdrawnAt <= now);
    await prisma.asset.update({ where: { id: asset.id }, data: { status: "EXPIRED" } });
    await prisma.auditLog.create({
      data: {
        action: withdrawn ? "asset.consent_withdrawn" : "asset.expired",
        entity: "Asset", entityId: asset.id, before: { status: asset.status }, after: { status: "EXPIRED" },
      },
    });
    for (const d of asset.distributions) {
      if (d.platform === "HUBSPOT") {
        await boss.send(QUEUES.hubspotRemove, { distributionId: d.id, permanent: withdrawn });
      }
      // TODO: Meta removal once Meta destinations are confirmed.
    }
  }

  for (const days of EXPIRY_WARNING_DAYS) {
    const from = new Date(now.getTime() + (days - 1) * DAY);
    const to = new Date(now.getTime() + days * DAY);
    const upcoming = await prisma.rightsRecord.findMany({
      where: { expiryDate: { gt: from, lte: to }, withdrawnAt: null },
      include: { assets: { include: { asset: { include: { owner: true, usages: { where: { removedAt: null } } } } } } },
    });
    for (const r of upcoming) {
      for (const { asset } of r.assets) {
        // TODO: send via Amazon SES to the owner and rights managers.
        console.log(
          `[rights.expiry] ${days} days: "${asset.title}" (owner ${asset.owner.email}) used in ${asset.usages.length} places`,
        );
      }
    }
  }

  return { expired: lapsed.length };
}
