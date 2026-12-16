// Background worker: file processing, HubSpot and Meta sync, expiry enforcement,
// usage scans and notifications. Run with `npm run worker`.
import "dotenv/config";
import { getBoss, QUEUES } from "@/lib/queue";
import { processAsset } from "./jobs/process-asset";
import { hubspotRemove, hubspotSync } from "./jobs/hubspot";
import { metaPush, metaRemove, scanMetaUsage } from "./jobs/meta";
import { rightsExpiry } from "./jobs/rights-expiry";
import { crawlWebsite, reapStaleUsages, scanHubspotUsage } from "./jobs/usage";

const TZ = { tz: "Australia/Sydney" };
const hubspotOn = () => Boolean(process.env.HUBSPOT_ACCESS_TOKEN);
const metaOn = () => Boolean(process.env.META_SYSTEM_USER_TOKEN && process.env.META_AD_ACCOUNT_ID);

async function run<T>(name: string, fn: () => Promise<T>) {
  const started = Date.now();
  const result = await fn();
  console.log(`[${name}] done in ${Date.now() - started}ms`, result ?? "");
  return result;
}

async function main() {
  const boss = await getBoss();
  boss.on("error", (err) => console.error("[pg-boss]", err));

  await boss.work(QUEUES.processAsset, async ([job]) => run("asset.process", () => processAsset(job.data as never)));
  await boss.work(QUEUES.hubspotSync, async ([job]) => (hubspotOn() ? run("hubspot.sync", () => hubspotSync(job.data as never)) : undefined));
  await boss.work(QUEUES.hubspotRemove, async ([job]) => (hubspotOn() ? run("hubspot.remove", () => hubspotRemove(job.data as never)) : undefined));
  await boss.work(QUEUES.metaPush, async ([job]) => (metaOn() ? run("meta.push", () => metaPush(job.data as never)) : undefined));
  await boss.work(QUEUES.metaRemove, async ([job]) => (metaOn() ? run("meta.remove", () => metaRemove(job.data as never)) : undefined));
  await boss.work(QUEUES.rightsExpiry, async () => run("rights.expiry", () => rightsExpiry()));
  await boss.work(QUEUES.usageScanHubspot, async () => {
    if (hubspotOn()) await run("usage.scan.hubspot", scanHubspotUsage);
    await run("usage.crawl", () => crawlWebsite());
  });
  await boss.work(QUEUES.usageScanMeta, async () => (metaOn() ? run("usage.scan.meta", scanMetaUsage) : undefined));
  await boss.work(QUEUES.usageReap, async () => run("usage.reap", () => reapStaleUsages()));

  // Sydney time. Scans run before the expiry job so warnings list fresh usage.
  await boss.schedule(QUEUES.usageScanHubspot, "0 1 * * *", null, TZ);
  await boss.schedule(QUEUES.usageScanMeta, "30 1 * * *", null, TZ);
  await boss.schedule(QUEUES.rightsExpiry, "0 2 * * *", null, TZ);
  await boss.schedule(QUEUES.usageReap, "0 3 * * *", null, TZ);

  console.log(`DAM worker started (HubSpot ${hubspotOn() ? "on" : "off"}, Meta ${metaOn() ? "on" : "off"})`);
  const stop = async () => { await boss.stop(); process.exit(0); };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

main().catch((err) => { console.error(err); process.exit(1); });
