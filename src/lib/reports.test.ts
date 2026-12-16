import { describe, expect, it } from "vitest";
import { toCsv } from "./reports";

describe("toCsv", () => {
  it("quotes commas, quotes and dates", () => {
    expect(toCsv([{ a: 'x, "y"', b: new Date("2027-01-02T00:00:00Z") }])).toBe('a,b\n"x, ""y""",2027-01-02');
  });
});
