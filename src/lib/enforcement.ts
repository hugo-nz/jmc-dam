import { prisma } from "./db";
import { audit } from "./assets";
import { getBoss, QUEUES } from "./queue";
import { appUrl, sendEmail } from "./email";

/**
 * Takes an asset out of circulation: marks it expired, logs why, and queues
 * removal of every live HubSpot and Meta copy. Consent withdrawals use
 * HubSpot's permanent (GDPR) delete.
 */
export async function expireAsset(assetId: string, reason: "expired" | "consent_withdrawn", userId: string | null = null) {
  const asset = await prisma.asset.findUniqueOrThrow({
    where: { id: assetId },
    include: { distributions: { where: { status: "LIVE" } }, owner: true, usages: { where: { removedAt: null } } },
  });
  if (asset.status !== "EXPIRED") {
    await prisma.asset.update({ where: { id: assetId }, data: { status: "EXPIRED" } });
    await audit(userId, `asset.${reason}`, "Asset", assetId, { status: asset.status }, { status: "EXPIRED" });
  }
  const boss = await getBoss();
  const permanent = reason === "consent_withdrawn";
  for (const d of asset.distributions) {
    await boss.send(d.platform === "HUBSPOT" ? QUEUES.hubspotRemove : QUEUES.metaRemove, { distributionId: d.id, permanent });
  }

  if (asset.status !== "EXPIRED") {
    const managers = await prisma.user.findMany({ where: { role: { in: ["RIGHTS_MANAGER", "ADMIN"] }, active: true } });
    const why = reason === "consent_withdrawn" ? "consent was withdrawn" : "its rights expired";
    await sendEmail(
      [asset.owner.email, ...managers.map((m) => m.email)],
      `Action needed: "${asset.title}" has been taken down`,
      [
        `"${asset.title}" was expired because ${why}. Its HubSpot and Meta copies are being removed.`,
        asset.usages.length
          ? `It is still used in ${asset.usages.length} place(s). Please replace it:\n${asset.usages.map((u) => `• ${u.title ?? u.locationRef} ${u.locationRef.startsWith("http") ? u.locationRef : ""}`).join("\n")}`
          : "No remaining usage is known.",
        "",
        appUrl(`/assets/${asset.id}`),
      ].join("\n"),
    );
  }
  return asset.distributions.length;
}
