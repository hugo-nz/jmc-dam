// File storage. Production uses S3 (Sydney) with short-lived signed links.
// STORAGE_DRIVER=local keeps files under ./.storage for development without
// Docker or AWS; links then point at /api/dev-storage with an HMAC signature.
import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const isLocal = () => process.env.STORAGE_DRIVER === "local";
const LOCAL_ROOT = path.resolve(process.cwd(), ".storage");
const bucket = () => process.env.S3_BUCKET ?? "jmc-dam";

let client: S3Client | undefined;
function s3() {
  client ??= new S3Client({
    region: process.env.AWS_REGION ?? "ap-southeast-2",
    ...(process.env.S3_ENDPOINT ? { endpoint: process.env.S3_ENDPOINT, forcePathStyle: true } : {}),
  });
  return client;
}

/** Key layout: originals/, renditions/, documents/ (release forms, licences). */
export function originalKey(assetId: string, version: number, fileName: string) {
  return `originals/${assetId}/v${version}/${safeName(fileName)}`;
}

export function documentKey(id: string, fileName: string) {
  return `documents/${id}/${safeName(fileName)}`;
}

export function safeName(fileName: string) {
  return fileName.replace(/[^\w.\-]+/g, "_").slice(0, 150);
}

// ---------- local driver helpers ----------

function localPath(key: string) {
  const p = path.resolve(LOCAL_ROOT, key);
  if (!p.startsWith(LOCAL_ROOT + path.sep)) throw new Error("Invalid key");
  return p;
}

function sign(method: string, key: string, expires: number) {
  const secret = process.env.NEXTAUTH_SECRET ?? "";
  return createHmac("sha256", secret).update(`${method}\n${key}\n${expires}`).digest("hex");
}

function localUrl(method: "GET" | "PUT", key: string, expiresIn: number, fileName?: string) {
  const expires = Math.floor(Date.now() / 1000) + expiresIn;
  const qs = new URLSearchParams({ expires: String(expires), sig: sign(method, key, expires) });
  if (fileName) qs.set("download", fileName);
  return `/api/dev-storage/${key}?${qs}`;
}

export function verifyLocalSignature(method: string, key: string, expires: string, sig: string) {
  const exp = Number(expires);
  if (!Number.isFinite(exp) || exp < Date.now() / 1000) return false;
  const expected = Buffer.from(sign(method, key, exp));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

// ---------- public API ----------

/** Browser uploads straight to storage with a short-lived signed URL. */
export async function presignUpload(key: string, contentType: string, expiresIn = 900) {
  if (isLocal()) return localUrl("PUT", key, expiresIn);
  const cmd = new PutObjectCommand({ Bucket: bucket(), Key: key, ContentType: contentType });
  return getSignedUrl(s3(), cmd, { expiresIn });
}

/** Every view or download goes through a short-lived signed link. */
export async function presignDownload(key: string, fileName?: string, expiresIn = 300) {
  if (isLocal()) return localUrl("GET", key, expiresIn, fileName);
  const cmd = new GetObjectCommand({
    Bucket: bucket(),
    Key: key,
    ...(fileName ? { ResponseContentDisposition: `attachment; filename="${safeName(fileName)}"` } : {}),
  });
  return getSignedUrl(s3(), cmd, { expiresIn });
}

export async function getObject(key: string): Promise<Buffer> {
  if (isLocal()) return readFile(localPath(key));
  const obj = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
  return Buffer.from(await obj.Body!.transformToByteArray());
}

export async function putObject(key: string, body: Buffer, contentType: string) {
  if (isLocal()) {
    const p = localPath(key);
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, body);
    await writeFile(`${p}.type`, contentType);
    return;
  }
  await s3().send(new PutObjectCommand({ Bucket: bucket(), Key: key, Body: body, ContentType: contentType }));
}

export async function localContentType(key: string) {
  try {
    return (await readFile(`${localPath(key)}.type`, "utf8")).trim();
  } catch {
    return "application/octet-stream";
  }
}
