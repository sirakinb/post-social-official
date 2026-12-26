import { describe, expect, it } from "vitest";
import { buildDashboard } from "../../../../../backend/lib/analytics-dashboard";
import { TABS } from "@/lib/beta/analytics-view";
import { loadAcrossZones } from "@/test/across-zones";
import { AnalyticsView, type AnalyticsData } from "./analytics-view";

const NOW = Date.parse("2026-11-15T12:00:00Z");
const built = buildDashboard({
  now: NOW, days: 30, refreshesUsed: 0, history: [],
  accounts: [{ id: "ig", platform: "instagram", display_name: "Maker", handle: "maker", avatar_url: null, health: "connected" }],
  followers: [{ connected_account_id: "ig", day: "2026-11-15", followers: 1000, source: "official" }],
  posts: [], previousPosts: [], knownFrom: [],
});
// Read at 9:30 pm on Nov 14 in New York: already Nov 15 in UTC, where the server renders.
const data: AnalyticsData = { ...built, updated_at: "2026-11-15T02:30:00Z", period: "last_30_days", platforms: [{ platform: "instagram", platform_name: "Instagram" }] };

describe("the Analytics page", () => {
  it.each(TABS.map((t) => t.id))("loads the %s tab in Safari without a mismatch, and says when the numbers were read", async (tab) => {
    const page = await loadAcrossZones(<AnalyticsView data={data} postCount={0} tab={tab} query={{}} posts={[]} topPosts={[]} showSources={false} />);
    expect(page.errors).toEqual([]);
    expect(page.serverHtml).toContain("Numbers last read");
    expect(page.serverHtml).not.toContain("2:30");
    expect(page.container.textContent).toContain("Numbers last read Nov 14 at 9:30 PM, your time.");
    page.unmount();
  });
});
