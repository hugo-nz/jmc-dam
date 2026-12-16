// Thin client for the HubSpot Files API (date-versioned, 2026-09).
// https://developers.hubspot.com/docs/api-reference/latest/files/guide.md
import { env } from "./env";

const BASE = "https://api.hubapi.com/files/2026-09";

function headers() {
  const token = env().HUBSPOT_ACCESS_TOKEN;
  if (!token) throw new Error("HUBSPOT_ACCESS_TOKEN is not set");
  return { Authorization: `Bearer ${token}` };
}

export interface HubspotFile {
  id: string;
  url: string;
  parentFolderId?: string;
  access: string;
}

async function check(res: Response): Promise<Response> {
  if (!res.ok) throw new Error(`HubSpot ${res.status}: ${await res.text()}`);
  return res;
}

/** Upload approved content into the DAM folder (public, so pages and emails can embed it). */
export async function uploadFile(
  data: Blob,
  fileName: string,
  folderPath = env().HUBSPOT_FOLDER_PATH,
): Promise<HubspotFile> {
  const form = new FormData();
  form.append("file", data, fileName);
  form.append("fileName", fileName);
  form.append("folderPath", folderPath);
  form.append("options", JSON.stringify({ access: "PUBLIC_NOT_INDEXABLE", overwrite: false }));
  const res = await check(await fetch(`${BASE}/files`, { method: "POST", headers: headers(), body: form }));
  return (await res.json()) as HubspotFile;
}

/** Replace file contents in place: pages and emails using it pick up the new version. */
export async function replaceFile(fileId: string, data: Blob, fileName: string): Promise<HubspotFile> {
  const form = new FormData();
  form.append("file", data, fileName);
  form.append("options", JSON.stringify({ access: "PUBLIC_NOT_INDEXABLE" }));
  const res = await check(
    await fetch(`${BASE}/files/${fileId}`, { method: "PUT", headers: headers(), body: form }),
  );
  return (await res.json()) as HubspotFile;
}

/** Remove on expiry. `permanent` uses the GDPR delete for consent withdrawals. */
export async function deleteFile(fileId: string, permanent = false): Promise<void> {
  const path = permanent ? `${BASE}/files/${fileId}/gdpr-delete` : `${BASE}/files/${fileId}`;
  await check(await fetch(path, { method: "DELETE", headers: headers() }));
}

// ---------- Content (read-only, for usage tracking) ----------

export type ContentKind = "WEB_PAGE" | "LANDING_PAGE" | "BLOG_POST" | "MARKETING_EMAIL";

// Long-standing v3 list endpoints; all page with `after` and return `results`.
const CONTENT_ENDPOINTS: Record<ContentKind, string> = {
  WEB_PAGE: "https://api.hubapi.com/cms/v3/pages/site-pages",
  LANDING_PAGE: "https://api.hubapi.com/cms/v3/pages/landing-pages",
  BLOG_POST: "https://api.hubapi.com/cms/v3/blogs/posts",
  MARKETING_EMAIL: "https://api.hubapi.com/marketing/v3/emails",
};

export interface ContentItem {
  kind: ContentKind;
  id: string;
  title: string;
  url: string | null;
  raw: unknown;
}

/** Yields every page, landing page, blog post and marketing email, with its full JSON for scanning. */
export async function* listContent(kind: ContentKind): AsyncGenerator<ContentItem> {
  let after: string | undefined;
  do {
    const url = new URL(CONTENT_ENDPOINTS[kind]);
    url.searchParams.set("limit", "100");
    if (kind !== "MARKETING_EMAIL") url.searchParams.set("archived", "false");
    if (after) url.searchParams.set("after", after);
    const res = await check(await fetch(url, { headers: headers() }));
    const body = (await res.json()) as { results?: Record<string, unknown>[]; paging?: { next?: { after?: string } } };
    for (const r of body.results ?? []) {
      yield {
        kind,
        id: String(r.id),
        title: String(r.name ?? r.htmlTitle ?? r.subject ?? r.id),
        url: (r.url as string) || (r.absoluteUrl as string) || null,
        raw: r,
      };
    }
    after = body.paging?.next?.after;
  } while (after);
}
