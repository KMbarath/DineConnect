import { describe, expect, it } from "vitest";
import { money, pad2, timeAgo } from "@/lib/utils";

describe("formatting", () => {
  it("formats rupees", () => expect(money("882")).toContain("882.00"));
  it("pads table numbers", () => expect(pad2(5)).toBe("05"));
  it("describes recent times", () => expect(timeAgo(new Date().toISOString())).toBe("just now"));
});
