import { z } from "zod";

// Validated at first use so `next build` works without secrets present.
const schema = z.object({
  DATABASE_URL: z.string().url(),
  NEXTAUTH_SECRET: z.string().min(32),
  ENTRA_TENANT_ID: z.string().min(1),
  ENTRA_CLIENT_ID: z.string().min(1),
  ENTRA_CLIENT_SECRET: z.string().min(1),
  ENTRA_GROUP_ADMIN: z.string().optional(),
  ENTRA_GROUP_RIGHTS_MANAGER: z.string().optional(),
  ENTRA_GROUP_CONTRIBUTOR: z.string().optional(),
  ENTRA_GROUP_PUBLISHER: z.string().optional(),
  AWS_REGION: z.string().default("ap-southeast-2"),
  S3_BUCKET: z.string().default("jmc-dam"),
  S3_ENDPOINT: z.string().url().optional(), // MinIO in local development
  HUBSPOT_ACCESS_TOKEN: z.string().optional(),
  HUBSPOT_FOLDER_PATH: z.string().default("/DAM"),
  META_SYSTEM_USER_TOKEN: z.string().optional(),
  META_AD_ACCOUNT_ID: z.string().optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;
export function env(): Env {
  cached ??= schema.parse(process.env);
  return cached;
}
