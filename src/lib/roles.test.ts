import { describe, expect, it } from "vitest";
import { can, roleFromGroups } from "./roles";

const mapping = { ADMIN: "g-admin", RIGHTS_MANAGER: "g-rights", PUBLISHER: "g-pub" };

describe("roleFromGroups", () => {
  it("defaults to VIEWER", () => {
    expect(roleFromGroups([], mapping)).toBe("VIEWER");
    expect(roleFromGroups(undefined, mapping)).toBe("VIEWER");
  });
  it("picks the highest role", () => {
    expect(roleFromGroups(["g-pub", "g-rights"], mapping)).toBe("RIGHTS_MANAGER");
  });
});

describe("can", () => {
  it("only lets rights managers and admins edit rights", () => {
    expect(can("RIGHTS_MANAGER", "rights.edit")).toBe(true);
    expect(can("PUBLISHER", "rights.edit")).toBe(false);
  });
  it("lets publishers share", () => {
    expect(can("PUBLISHER", "asset.share")).toBe(true);
    expect(can("VIEWER", "asset.share")).toBe(false);
  });
});
