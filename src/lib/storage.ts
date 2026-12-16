import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "./env";

let client: S3Client | undefined;
function s3() {
  const e = env();
  client ??= new S3Client({
    region: e.AWS_REGION,
    ...(e.S3_ENDPOINT ? { endpoint: e.S3_ENDPOINT, forcePathStyle: true } : {}),
  });
  return client;
}

/** Key layout: originals/, renditions/, documents/ (release forms, licences). */
export function originalKey(assetId: string, version: number, fileName: string) {
  const safe = fileName.replace(/[^\w.\-]+/g, "_");
  return `originals/${assetId}/v${version}/${safe}`;
}

/** Browser uploads straight to S3 with a short-lived signed URL. */
export async function presignUpload(key: string, contentType: string, expiresIn = 900) {
  const cmd = new PutObjectCommand({ Bucket: env().S3_BUCKET, Key: key, ContentType: contentType });
  return getSignedUrl(s3(), cmd, { expiresIn });
}

/** Every view or download goes through a short-lived signed link. */
export async function presignDownload(key: string, fileName?: string, expiresIn = 300) {
  const cmd = new GetObjectCommand({
    Bucket: env().S3_BUCKET,
    Key: key,
    ...(fileName ? { ResponseContentDisposition: `attachment; filename="${fileName}"` } : {}),
  });
  return getSignedUrl(s3(), cmd, { expiresIn });
}

export { s3 };
