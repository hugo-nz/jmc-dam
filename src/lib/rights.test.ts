import { describe, expect, it } from "vitest";
import { checkShare, effectiveExpiry, type RightsInput } from "./rights";

const now = new Date("2027-03-01T00:00:00Z");

function right(overrides: Partial<RightsInput> = {}): RightsInput {
  return {
    id: "r1",
    startDate: new Date("2026-01-01T00:00:00Z"),
    expiryDate: new Date("2028-01-01T00:00:00Z"),
    withdrawnAt: null,
    permittedChannels: ["WEBSITE", "EMAIL", "SOCIAL_ORGANIC"],
    guardianSigned: false,
    coversMinor: false,
    ...overrides,
  };
}

describe("checkShare", () => {
  it("allows an approved asset with a current right for the channel", () => {
    const res = checkShare({ status: "APPROVED", rights: [right()] }, "WEBSITE", now);
    expect(res).toEqual({ allowed: true, reasons: [] });
  });

  it("blocks assets that are not approved", () => {
    const res = checkShare({ status: "IN_REVIEW", rights: [right()] }, "WEBSITE", now);
    expect(res.allowed).toBe(false);
    expect(res.reasons[0]).toEqual({ code: "NOT_APPROVED", status: "IN_REVIEW" });
  });

  it("blocks assets with no rights records", () => {
    const res = checkShare({ status: "APPROVED", rights: [] }, "EMAIL", now);
    expect(res.reasons).toContainEqual({ code: "NO_RIGHTS" });
  });

  it("blocks when any right has expired (strictest wins)", () => {
    const res = checkShare(
      {
        status: "APPROVED",
        rights: [right(), right({ id: "r2", expiryDate: new Date("2027-02-01T00:00:00Z") })],
      },
      "WEBSITE",
      now,
    );
    expect(res.reasons).toEqual([{ code: "EXPIRED", rightsId: "r2" }]);
  });

  it("blocks withdrawn consent immediately", () => {
    const res = checkShare(
      { status: "APPROVED", rights: [right({ withdrawnAt: new Date("2027-02-28T00:00:00Z") })] },
      "WEBSITE",
      now,
    );
    expect(res.reasons).toContainEqual({ code: "WITHDRAWN", rightsId: "r1" });
  });

  it("blocks channels the release does not cover", () => {
    const res = checkShare({ status: "APPROVED", rights: [right()] }, "SOCIAL_PAID", now);
    expect(res.reasons).toEqual([
      { code: "CHANNEL_NOT_PERMITTED", rightsId: "r1", channel: "SOCIAL_PAID" },
    ]);
  });

  it("requires a guardian signature for minors", () => {
    const res = checkShare(
      { status: "APPROVED", rights: [right({ coversMinor: true })] },
      "WEBSITE",
      now,
    );
    expect(res.reasons).toContainEqual({ code: "GUARDIAN_SIGNATURE_MISSING", rightsId: "r1" });
  });

  it("treats perpetual rights as current", () => {
    const res = checkShare(
      { status: "APPROVED", rights: [right({ expiryDate: null })] },
      "EMAIL",
      now,
    );
    expect(res.allowed).toBe(true);
  });
});

describe("effectiveExpiry", () => {
  it("returns the earliest expiry", () => {
    const d = effectiveExpiry([
      right({ expiryDate: new Date("2028-01-01T00:00:00Z") }),
      right({ expiryDate: new Date("2027-06-01T00:00:00Z") }),
      right({ expiryDate: null }),
    ]);
    expect(d?.toISOString()).toBe("2027-06-01T00:00:00.000Z");
  });

  it("returns null when every right is perpetual", () => {
    expect(effectiveExpiry([right({ expiryDate: null })])).toBeNull();
  });
});

describe("describeReason", async () => {
  const { describeReason } = await import("./rights");
  it("names the rights holder", () => {
    expect(describeReason({ code: "EXPIRED", rightsId: "r1" }, { r1: "Sam Lee" })).toBe("Rights from Sam Lee have expired");
  });
});
