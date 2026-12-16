import { describe, expect, it } from "vitest";
import {
  buildHubfsIndex, extractImageUrls, extractSitemapUrls, extractUrls, findDistributions, hammingDistance, hubfsKey,
} from "./usage";

describe("hubfsKey", () => {
  it("ignores host and resize parameters", () => {
    const a = hubfsKey("https://123.fs1.hubspotusercontent-na1.net/hubfs/123/DAM/Open%20Day.jpg");
    const b = hubfsKey("https://www.example.edu.au/hs-fs/hubfs/123/DAM/open day.jpg?width=800&name=open.jpg");
    expect(a).toBe("/hubfs/123/dam/open day.jpg");
    expect(b).toBe(a);
  });
  it("returns null for non-HubSpot files", () => {
    expect(hubfsKey("https://cdn.example.com/a.jpg")).toBeNull();
  });
});

describe("findDistributions", () => {
  const index = buildHubfsIndex([
    { id: "d1", externalUrl: "https://123.fs1.hubspotusercontent-na1.net/hubfs/123/DAM/hero.jpg" },
    { id: "d2", externalUrl: "https://123.fs1.hubspotusercontent-na1.net/hubfs/123/DAM/other.jpg" },
  ]);
  it("finds files referenced in widget JSON with escaped slashes", () => {
    const json = String.raw`{"widgets":{"hero":{"src":"https:\/\/www.example.edu.au\/hubfs\/123\/DAM\/hero.jpg?width=1200"}}}`;
    expect(findDistributions(json, index)).toEqual(["d1"]);
  });
  it("finds files in email HTML", () => {
    expect(findDistributions('<img src="https://123.fs1.hubspotusercontent-na1.net/hubfs/123/DAM/other.jpg">', index)).toEqual(["d2"]);
  });
});

describe("extractUrls", () => {
  it("dedupes and trims punctuation", () => {
    expect(extractUrls("see https://a.com/x.jpg, and https://a.com/x.jpg.")).toEqual(["https://a.com/x.jpg"]);
  });
});

describe("hammingDistance", () => {
  it("counts differing bits", () => {
    expect(hammingDistance("ffffffffffffffff", "fffffffffffffffe")).toBe(1);
    expect(hammingDistance("0000000000000000", "0000000000000000")).toBe(0);
  });
});

describe("page parsing", () => {
  it("extracts images relative to the page", () => {
    const html = '<img src="/a.jpg"><img srcset="/b.jpg 1x, /c.jpg 2x"><meta property="og:image" content="https://x.com/d.jpg">';
    expect(extractImageUrls(html, "https://site.com/page")).toEqual([
      "https://site.com/a.jpg", "https://site.com/b.jpg", "https://site.com/c.jpg", "https://x.com/d.jpg",
    ]);
  });
  it("reads sitemap locations", () => {
    expect(extractSitemapUrls("<url><loc>https://s.com/a</loc></url><url><loc> https://s.com/b?x=1&amp;y=2 </loc></url>")).toEqual([
      "https://s.com/a", "https://s.com/b?x=1&y=2",
    ]);
  });
});
