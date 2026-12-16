// Core sharing rule for the DAM.
// An asset may leave the DAM (download, HubSpot sync, Meta push) only when:
//   1. it is APPROVED,
//   2. it has at least one rights record,
//   3. every linked rights record is current (started, not expired, not withdrawn),
//   4. every linked rights record permits the target channel,
//   5. any release for a minor has a guardian signature.
// The strictest right wins.

import type { AssetStatus, Channel } from "@/generated/prisma/enums";

export interface RightsInput {
  id: string;
  startDate: Date;
  expiryDate: Date | null;
  withdrawnAt: Date | null;
  permittedChannels: Channel[];
  guardianSigned: boolean;
  coversMinor: boolean;
}

export interface ShareCheckInput {
  status: AssetStatus;
  rights: RightsInput[];
}

export type ShareBlockReason =
  | { code: "NOT_APPROVED"; status: AssetStatus }
  | { code: "NO_RIGHTS" }
  | { code: "NOT_STARTED"; rightsId: string }
  | { code: "EXPIRED"; rightsId: string }
  | { code: "WITHDRAWN"; rightsId: string }
  | { code: "CHANNEL_NOT_PERMITTED"; rightsId: string; channel: Channel }
  | { code: "GUARDIAN_SIGNATURE_MISSING"; rightsId: string };

export interface ShareCheckResult {
  allowed: boolean;
  reasons: ShareBlockReason[];
}

export function isRightCurrent(right: RightsInput, now: Date): boolean {
  if (right.withdrawnAt && right.withdrawnAt <= now) return false;
  if (right.startDate > now) return false;
  if (right.expiryDate && right.expiryDate <= now) return false;
  return true;
}

export function checkShare(
  asset: ShareCheckInput,
  channel: Channel,
  now: Date = new Date(),
): ShareCheckResult {
  const reasons: ShareBlockReason[] = [];

  if (asset.status !== "APPROVED") {
    reasons.push({ code: "NOT_APPROVED", status: asset.status });
  }
  if (asset.rights.length === 0) {
    reasons.push({ code: "NO_RIGHTS" });
  }

  for (const r of asset.rights) {
    if (r.withdrawnAt && r.withdrawnAt <= now) {
      reasons.push({ code: "WITHDRAWN", rightsId: r.id });
    } else if (r.startDate > now) {
      reasons.push({ code: "NOT_STARTED", rightsId: r.id });
    } else if (r.expiryDate && r.expiryDate <= now) {
      reasons.push({ code: "EXPIRED", rightsId: r.id });
    }
    if (!r.permittedChannels.includes(channel)) {
      reasons.push({ code: "CHANNEL_NOT_PERMITTED", rightsId: r.id, channel });
    }
    if (r.coversMinor && !r.guardianSigned) {
      reasons.push({ code: "GUARDIAN_SIGNATURE_MISSING", rightsId: r.id });
    }
  }

  return { allowed: reasons.length === 0, reasons };
}

/** Earliest expiry across an asset's rights, or null if all are perpetual. */
export function effectiveExpiry(rights: RightsInput[]): Date | null {
  const dates = rights
    .map((r) => r.expiryDate)
    .filter((d): d is Date => d !== null);
  if (dates.length === 0) return null;
  return new Date(Math.min(...dates.map((d) => d.getTime())));
}

/** Days before expiry at which owners and rights managers are warned. */
export const EXPIRY_WARNING_DAYS = [60, 30, 7] as const;
