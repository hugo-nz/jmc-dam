// Pure helpers for usage detection, kept separate so they can be tested.

/** Days without being seen before a usage is marked as removed. */
export const USAGE_STALE_DAYS = 14;

/** All absolute URLs inside a blob of text or serialised JSON (HTML, widget data, etc.). */
export function extractUrls(text: string): string[] {
  const out = new Set<string>();
  const unescaped = text.replace(/\\\//g, "/").replace(/\\u002F/gi, "/").replace(/&amp;/g, "&");
  for (const m of unescaped.matchAll(/https?:\/\/[^\s"'<>()\\]+/g)) out.add(m[0].replace(/[),.;]+$/, ""));
  return [...out];
}

/**
 * HubSpot serves the same file from several hosts and adds resize parameters,
 * so files are compared on the path from "/hubfs/" onwards, decoded and lower-cased.
 */
export function hubfsKey(url: string): string | null {
  try {
    const u = new URL(url);
    const i = u.pathname.toLowerCase().indexOf("/hubfs/");
    if (i === -1) return null;
    let path = decodeURIComponent(u.pathname.slice(i)).toLowerCase();
    // Resized copies: /hubfs/123/DAM/photo.jpg?width=800 or /hs-fs/hubfs/... prefixes.
    path = path.replace(/\/+/g, "/");
    return path;
  } catch {
    return null;
  }
}

/** Map of hubfs key → distribution id, from the DAM's own records. */
export function buildHubfsIndex(distributions: { id: string; externalUrl: string | null }[]) {
  const index = new Map<string, string>();
  for (const d of distributions) {
    const key = d.externalUrl ? hubfsKey(d.externalUrl) : null;
    if (key) index.set(key, d.id);
  }
  return index;
}

export function findDistributions(text: string, index: Map<string, string>): string[] {
  const hits = new Set<string>();
  for (const url of extractUrls(text)) {
    const key = hubfsKey(url);
    const id = key ? index.get(key) : undefined;
    if (id) hits.add(id);
  }
  return [...hits];
}

/** Hamming distance between two 64-bit hex hashes. */
export function hammingDistance(a: string, b: string): number {
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let n = 0;
  while (x) { n += Number(x & 1n); x >>= 1n; }
  return n;
}

/** Perceptual hashes this close are treated as the same image (resized or recompressed). */
export const PHASH_MATCH_THRESHOLD = 6;

/** Image URLs on an HTML page (img src and srcset, og:image). */
export function extractImageUrls(html: string, base: string): string[] {
  const out = new Set<string>();
  const add = (raw: string) => {
    try { out.add(new URL(raw.trim().split(/\s+/)[0], base).toString()); } catch { /* ignore */ }
  };
  for (const m of html.matchAll(/<img\b[^>]*?\bsrc=["']([^"']+)["']/gi)) add(m[1]);
  for (const m of html.matchAll(/\bsrcset=["']([^"']+)["']/gi)) m[1].split(",").forEach(add);
  for (const m of html.matchAll(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/gi)) add(m[1]);
  return [...out].filter((u) => /^https?:/.test(u));
}

export function extractSitemapUrls(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, "&"));
}
