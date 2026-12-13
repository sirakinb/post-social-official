// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Sql } from "../access";
import { fileLimit, overFileLimit } from "./file-limit";

const GB = 1024 * 1024 * 1024;
const plans = (row: Record<string, unknown> | null) => (async () => (row ? [row] : [])) as unknown as Sql;

describe("a plan's largest file", () => {
  it("is read from the workspace's plan", async () => {
    expect(await fileLimit(plans({ name: "Free", max_media_file_bytes: String(GB) }), "w1")).toEqual({ plan: "Free", bytes: GB });
    expect(await fileLimit(plans({ name: "Paid", max_media_file_bytes: String(20 * GB) }), "w1")).toEqual({ plan: "Paid", bytes: 20 * GB });
  });

  it("never goes past 20 GB, and falls back to 1 GB when the plan can't be read", async () => {
    expect((await fileLimit(plans({ name: "Paid", max_media_file_bytes: String(500 * GB) }), "w1")).bytes).toBe(20 * GB);
    expect((await fileLimit(plans(null), "w1")).bytes).toBe(GB);
    expect((await fileLimit(plans({ name: "Paid", max_media_file_bytes: "nonsense" }), "w1")).bytes).toBe(GB);
  });

  it("says what the plan allows and how to get more", () => {
    const free = { plan: "Free", bytes: GB };
    expect(overFileLimit(free, GB)).toBeNull();
    expect(overFileLimit(free, GB + 1)).toBe("Files can be at most 1 GB on the Free plan. Add a card on the Billing page for files up to 20 GB.");
    const paid = { plan: "Paid", bytes: 20 * GB };
    expect(overFileLimit(paid, 10 * GB)).toBeNull();
    expect(overFileLimit(paid, 20 * GB + 1)).toBe("Files can be at most 20 GB.");
  });
});
