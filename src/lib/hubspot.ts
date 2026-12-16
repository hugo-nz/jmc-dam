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
