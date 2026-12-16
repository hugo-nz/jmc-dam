import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";
import { listContent, type ContentKind } from "@/lib/hubspot";
import {
  buildHubfsIndex, extractImageUrls, extractSitemapUrls, findDistributions, hammingDistance,
  PHASH_MATCH_THRESHOLD, USAGE_STALE_DAYS,
} from "@/lib/usage";
import type { DetectionMethod, UsageLocation } from "@/generated/prisma/enums";
import { averageHash } from "./process-asset";

async function upsertUsage(u: {
  assetId: string; distributionId?: string; locationType: UsageLocation; locationRef: string; title?: string; method: DetectionMethod;
}) {
  await prisma.usage.upsert({
    where: { assetId_locationType_locationRef: { assetId: u.assetId, locationType: u.locationType, locationRef: u.locationRef } },
    create: { ...u },
    update: { lastSeenAt: new Date(), removedAt: null, title: u.title, distributionId: u.distributionId },
  });
}

/**
 * Nightly: read every HubSpot page, landing page, blog post and marketing email
 * and record which DAM-synced files each one uses.
 */
export async function scanHubspotUsage() {
  const distributions = await prisma.distribution.findMany({
    where: { platform: "HUBSPOT", externalUrl: { not: null } },
    select: { id: true, assetId: true, externalUrl: true },
  });
  const index = buildHubfsIndex(distributions);
  const assetOf = new Map(distributions.map((d) => [d.id, d.assetId]));
  const kinds: ContentKind[] = ["WEB_PAGE", "LANDING_PAGE", "BLOG_POST", "MARKETING_EMAIL"];
  let found = 0;
  for (const kind of kinds) {
    for await (const item of listContent(kind)) {
      for (const distributionId of findDistributions(JSON.stringify(item.raw), index)) {
        await upsertUsage({
          assetId: assetOf.get(distributionId)!, distributionId, locationType: kind,
          locationRef: item.url ?? `hubspot:${kind.toLowerCase()}:${item.id}`, title: item.title, method: "HUBSPOT_SCAN",
        });
        found++;
      }
    }
  }
  return { found };
}

/**
 * Weekly: crawl the public website's sitemap and match images by checksum, then
 * by perceptual hash. Catches copies uploaded to HubSpot outside the DAM.
 */
export async function crawlWebsite(sitemapUrl = process.env.WEBSITE_SITEMAP_URL, maxPages = 2000) {
  if (!sitemapUrl) return { skipped: "WEBSITE_SITEMAP_URL not set" };
  const versions = await prisma.assetVersion.findMany({
    where: { currentOf: { isNot: null } },
    select: { assetId: true, sha256: true, perceptualHash: true },
  });
  const bySha = new Map(versions.map((v) => [v.sha256, v.assetId]));
  const hashed = versions.filter((v) => v.perceptualHash);

  let pages = extractSitemapUrls(await (await fetch(sitemapUrl)).text());
  // Sitemap index: expand child sitemaps one level.
  if (pages.every((p) => p.endsWith(".xml"))) {
    const children = await Promise.all(pages.map(async (p) => extractSitemapUrls(await (await fetch(p)).text())));
    pages = children.flat();
  }
  const seenImages = new Map<string, string | null>();
  let found = 0;
  for (const page of pages.slice(0, maxPages)) {
    let html: string;
    try { html = await (await fetch(page, { headers: { "User-Agent": "DAM-usage-crawler" } })).text(); } catch { continue; }
    const title = html.match(/<title>([^<]*)<\/title>/i)?.[1]?.trim();
    for (const img of extractImageUrls(html, page)) {
      if (!seenImages.has(img)) seenImages.set(img, await identify(img, bySha, hashed));
      const assetId = seenImages.get(img);
      if (assetId) {
        await upsertUsage({ assetId, locationType: "WEB_PAGE", locationRef: page, title, method: "WEBSITE_CRAWL" });
        found++;
      }
    }
  }
  return { pages: Math.min(pages.length, maxPages), found };
}

async function identify(
  url: string,
  bySha: Map<string, string>,
  hashed: { assetId: string; perceptualHash: string | null }[],
): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("image/")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const exact = bySha.get(createHash("sha256").update(buf).digest("hex"));
    if (exact) return exact;
    const ph = await averageHash(buf);
    let best: { assetId: string; d: number } | null = null;
    for (const v of hashed) {
      const d = hammingDistance(ph, v.perceptualHash!);
      if (d <= PHASH_MATCH_THRESHOLD && (!best || d < best.d)) best = { assetId: v.assetId, d };
    }
    return best?.assetId ?? null;
  } catch {
    return null;
  }
}

/** Marks automatically detected usages as removed when scans stop finding them. */
export async function reapStaleUsages(now = new Date()) {
  const cutoff = new Date(now.getTime() - USAGE_STALE_DAYS * 86400000);
  const { count } = await prisma.usage.updateMany({
    where: { removedAt: null, method: { not: "MANUAL" }, lastSeenAt: { lt: cutoff } },
    data: { removedAt: now },
  });
  return { removed: count };
}

export { upsertUsage };
