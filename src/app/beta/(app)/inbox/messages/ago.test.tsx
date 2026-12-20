import { describe, expect, it } from "vitest";
import { loadAcrossZones } from "@/test/across-zones";
import { ago } from "./ago";

const NOW = Date.parse("2026-12-20T12:00:00Z");
const before = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

describe("how long ago a message was", () => {
  it("counts minutes and hours for the last day", () => {
    expect(ago(before(0), NOW)).toBe("now");
    expect(ago(before(5), NOW)).toBe("5m");
    expect(ago(before(180), NOW)).toBe("3h");
    expect(ago(before(23 * 60), NOW)).toBe("23h");
  });

  it("gives an older message its date in the person's own time zone, not the server's", async () => {
    // 9 pm on Dec 18 in New York: already Dec 19 in UTC, where the server renders.
    const page = await loadAcrossZones(<span>{ago("2026-12-19T02:00:00Z", NOW)}</span>);
    expect(page.errors).toEqual([]);
    expect(page.container.textContent).toBe("Dec 18");
    page.unmount();
  });
});
