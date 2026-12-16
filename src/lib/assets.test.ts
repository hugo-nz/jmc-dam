import { describe, expect, it } from "vitest";
import { libraryWhere } from "./assets";

describe("libraryWhere", () => {
  it("hides archived assets unless a status is chosen", () => {
    expect(libraryWhere({}).AND).toContainEqual({ status: { not: "ARCHIVED" } });
    expect(libraryWhere({ status: "ARCHIVED" }).AND).toContainEqual({ status: "ARCHIVED" });
  });
  it("searches titles, tags and metadata", () => {
    const where = libraryWhere({ q: "open day" });
    const or = (where.AND as { OR?: unknown[] }[])[0].OR;
    expect(or).toHaveLength(6);
  });
});
