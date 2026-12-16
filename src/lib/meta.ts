// Meta Marketing API client: ad account media library and creative scanning.
// https://developers.facebook.com/documentation/ads-commerce/marketing-api/reference/ad-account/adimages
const version = () => process.env.META_GRAPH_VERSION ?? "v26.0";
const base = () => `https://graph.facebook.com/${version()}`;

function config() {
  const token = process.env.META_SYSTEM_USER_TOKEN;
  const account = process.env.META_AD_ACCOUNT_ID;
  if (!token || !account) throw new Error("META_SYSTEM_USER_TOKEN and META_AD_ACCOUNT_ID must be set");
  return { token, account: account.startsWith("act_") ? account : `act_${account}` };
}

export const metaAccount = () => config().account;

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { token } = config();
  const res = await fetch(`${base()}${path}`, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
  const body = (await res.json()) as T & { error?: { message: string } };
  if (!res.ok || body.error) throw new Error(`Meta ${res.status}: ${body.error?.message ?? "request failed"}`);
  return body;
}

/** Uploads an image to the ad account library; returns its image hash. */
export async function uploadAdImage(bytes: Buffer, name: string) {
  const { account } = config();
  const form = new FormData();
  form.append("bytes", bytes.toString("base64"));
  form.append("name", name);
  const body = await call<{ images: Record<string, { hash: string; url: string }> }>(`/${account}/adimages`, { method: "POST", body: form });
  const img = Object.values(body.images)[0];
  return { externalId: img.hash, externalUrl: img.url };
}

/** Uploads a video from a short-lived signed URL; returns its video ID. */
export async function uploadAdVideo(fileUrl: string, name: string) {
  const { account } = config();
  const form = new FormData();
  form.append("file_url", fileUrl);
  form.append("name", name);
  const body = await call<{ id: string }>(`/${account}/advideos`, { method: "POST", body: form });
  return { externalId: body.id, externalUrl: null };
}

export async function deleteAdImage(hash: string) {
  const { account } = config();
  const form = new FormData();
  form.append("hash", hash);
  await call(`/${account}/adimages`, { method: "DELETE", body: form });
}

export async function deleteAdVideo(videoId: string) {
  await call(`/${videoId}`, { method: "DELETE" });
}

export interface Creative { id: string; name?: string; raw: unknown }

/** Every ad creative in the account, with the fields that reference images and videos. */
export async function* listCreatives(): AsyncGenerator<Creative> {
  const { account } = config();
  let next: string | undefined =
    `/${account}/adcreatives?limit=100&fields=id,name,image_hash,video_id,object_story_spec,asset_feed_spec,effective_object_story_id`;
  while (next) {
    const body: { data: Record<string, unknown>[]; paging?: { next?: string } } = await call(next);
    for (const c of body.data) yield { id: String(c.id), name: c.name as string | undefined, raw: c };
    next = body.paging?.next ? body.paging.next.replace(base(), "") : undefined;
  }
}
