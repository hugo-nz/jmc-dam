// Background worker: file processing, HubSpot sync, expiry enforcement, usage scans.
// Run with `npm run worker`.
import "dotenv/config";
import { getBoss, QUEUES } from "@/lib/queue";
import { processAsset } from "./jobs/process-asset";
import { hubspotRemove, hubspotSync } from "./jobs/hubspot";
import { rightsExpiry } from "./jobs/rights-expiry";

async function main() {
  const boss = await getBoss();
  boss.on("error", (err) => console.error("[pg-boss]", err));

  await boss.work(QUEUES.processAsset, async ([job]) => processAsset(job.data as never));
  await boss.work(QUEUES.hubspotSync, async ([job]) => hubspotSync(job.data as never));
  await boss.work(QUEUES.hubspotRemove, async ([job]) => hubspotRemove(job.data as never));
  await boss.work(QUEUES.rightsExpiry, async () => rightsExpiry());

  // Nightly at 2am Sydney time.
  await boss.schedule(QUEUES.rightsExpiry, "0 2 * * *", null, { tz: "Australia/Sydney" });

  // TODO: usage.scan.hubspot (pages, landing pages, blog posts, marketing emails)
  // TODO: usage.scan.meta, once the Meta destinations are confirmed.

  console.log("DAM worker started");
  const stop = async () => { await boss.stop(); process.exit(0); };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

main().catch((err) => { console.error(err); process.exit(1); });
