import { prisma } from "./db";
import { shareStatusByChannel } from "./assets";

/** Guest links only ever show assets that are approved with current rights for at least one external channel. */
export async function loadGuestCollection(token: string, now = new Date()) {
  const share = await prisma.collectionShare.findUnique({
    where: { token },
    include: {
      collection: {
        include: {
          assets: {
            include: {
              asset: {
                include: {
                  currentVersion: { include: { renditions: true } },
                  rights: { include: { rightsRecord: true, person: true } },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!share || share.revokedAt || share.expiresAt <= now) return null;
  const assets = share.collection.assets
    .map((ca) => ca.asset)
    .filter((a) => {
      const s = shareStatusByChannel(a.status, a.rights, now);
      return s.WEBSITE.allowed || s.EMAIL.allowed || s.SOCIAL_ORGANIC.allowed || s.SOCIAL_PAID.allowed || s.PRINT.allowed;
    });
  return { share, collection: share.collection, assets };
}
