import { PgBoss } from "pg-boss";

export const QUEUES = {
  processAsset: "asset.process",
  hubspotSync: "hubspot.sync",
  hubspotRemove: "hubspot.remove",
  metaPush: "meta.push",
  metaRemove: "meta.remove",
  rightsExpiry: "rights.expiry",
  usageScanHubspot: "usage.scan.hubspot",
  usageScanMeta: "usage.scan.meta",
  usageReap: "usage.reap",
  expiryNotify: "rights.notify",
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export interface ProcessAssetJob { versionId: string }
export interface HubspotSyncJob { assetId: string }
export interface HubspotRemoveJob { distributionId: string; permanent: boolean }
export interface MetaPushJob { assetId: string }
export interface RemoveJob { distributionId: string; permanent: boolean }

let boss: PgBoss | undefined;

/** Shared pg-boss instance; the queue lives in the same PostgreSQL database. */
export async function getBoss(): Promise<PgBoss> {
  if (!boss) {
    boss = new PgBoss(process.env.DATABASE_URL ?? "");
    await boss.start();
    for (const name of Object.values(QUEUES)) await boss.createQueue(name);
  }
  return boss;
}
