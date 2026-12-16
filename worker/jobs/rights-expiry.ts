import { prisma } from "@/lib/db";
import { expireAsset } from "@/lib/enforcement";
import { EXPIRY_WARNING_DAYS } from "@/lib/rights";
import { appUrl, sendEmail } from "@/lib/email";

const DAY = 24 * 60 * 60 * 1000;

/**
 * Nightly: expire assets whose rights lapsed or consent was withdrawn, pull
 * their copies from HubSpot, and warn owners ahead of upcoming expiries.
 */
export async function rightsExpiry(now = new Date()) {
  const lapsed = await prisma.asset.findMany({
    where: {
      status: { in: ["APPROVED", "IN_REVIEW", "RESTRICTED"] },
      rights: {
        some: {
          rightsRecord: { OR: [{ expiryDate: { lte: now } }, { withdrawnAt: { lte: now } }] },
        },
      },
    },
    include: { rights: { include: { rightsRecord: true } } },
  });

  for (const asset of lapsed) {
    const withdrawn = asset.rights.some((r) => r.rightsRecord.withdrawnAt && r.rightsRecord.withdrawnAt <= now);
    await expireAsset(asset.id, withdrawn ? "consent_withdrawn" : "expired");
  }

  const rightsManagers = (await prisma.user.findMany({ where: { role: { in: ["RIGHTS_MANAGER", "ADMIN"] }, active: true } })).map((u) => u.email);
  let warned = 0;
  for (const days of EXPIRY_WARNING_DAYS) {
    const from = new Date(now.getTime() + (days - 1) * DAY);
    const to = new Date(now.getTime() + days * DAY);
    const upcoming = await prisma.rightsRecord.findMany({
      where: { expiryDate: { gt: from, lte: to }, withdrawnAt: null },
      include: { assets: { include: { asset: { include: { owner: true, usages: { where: { removedAt: null } } } } } } },
    });
    for (const r of upcoming) {
      if (r.assets.length === 0) continue;
      const lines = r.assets.flatMap(({ asset }) => [
        `• ${asset.title} (${appUrl(`/assets/${asset.id}`)})`,
        ...(asset.usages.length
          ? asset.usages.map((u) => `    used on: ${u.title ?? u.locationRef}${u.locationRef.startsWith("http") ? ` ${u.locationRef}` : ""}`)
          : ["    no known usage"]),
      ]);
      await sendEmail(
        [...rightsManagers, ...r.assets.map(({ asset }) => asset.owner.email)],
        `Rights expire in ${days} days: ${r.holder}`,
        [
          `The ${r.type.toLowerCase().replace(/_/g, " ")} from ${r.holder} expires on ${r.expiryDate!.toLocaleDateString("en-AU", { timeZone: "Australia/Sydney" })}.`,
          `When it expires, these assets will be removed from HubSpot and Meta and blocked from download:`,
          "",
          ...lines,
          "",
          `Renew or extend the release here: ${appUrl(`/rights/${r.id}`)}`,
        ].join("\n"),
      );
      warned++;
    }
  }

  return { expired: lapsed.length, warned };
}
