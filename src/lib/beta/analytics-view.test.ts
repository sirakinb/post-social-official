import { describe, expect, it } from "vitest";
import { canSeeSources, count, localSlot, percent, resultsOf, signed, sortPosts, versus, viewLength, watchTime } from "./analytics-view";

describe("who sees where numbers came from", () => {
  it("everyone on dev; on production only the admins listed", () => {
    expect(canSeeSources("anyone@example.com", "development", "")).toBe(true);
    expect(canSeeSources("anyone@example.com", "production", "aki@example.com")).toBe(false);
    expect(canSeeSources("Aki@Example.com", "production", "ops@example.com, aki@example.com")).toBe(true);
    expect(canSeeSources(null, "production", "aki@example.com")).toBe(false);
    expect(canSeeSources("", "production", "")).toBe(false);
  });
});

describe("number formatting", () => {
  it("shows exact counts below 100K and short ones above", () => {
    expect(count(48_210)).toBe("48,210");
    expect(count(310_940)).toBe("310.9K");
    expect(signed(1200)).toBe("+1,200");
    expect(signed(-40)).toBe("−40");
    expect(signed(0)).toBe("0");
    expect(percent(0.064)).toBe("6.4%");
    expect(percent(0.25)).toBe("25%");
  });

  it("keeps a small rate readable instead of rounding it to nothing", () => {
    expect(percent(0.0004)).toBe("0.04%");
    expect(percent(0.00004)).toBe("<0.01%");
    expect(percent(0.001)).toBe("0.1%");
    expect(percent(0)).toBe("0%");
  });
});

describe("a number against the period before", () => {
  it("gives the change as a percentage of what it was", () => {
    expect(versus(112, 100, 30)).toEqual({ text: "+12% against the 30 days before", tone: "up" });
    expect(versus(95, 100, 7)).toEqual({ text: "−5% against the 7 days before", tone: "down" });
    expect(versus(1_015, 1_000, 15)).toEqual({ text: "+1.5% against the 15 days before", tone: "up" });
    expect(versus(2_600, 100, 30)?.text).toBe("+2,500% against the 30 days before");
  });

  it("says where a rate, or a count that started from nothing, came from", () => {
    expect(versus(0.004, 0.003, 30, true)).toEqual({ text: "Up from 0.3% in the 30 days before", tone: "up" });
    expect(versus(0.002, 0.003, 30, true)?.text).toBe("Down from 0.3% in the 30 days before");
    expect(versus(40, 0, 30)).toEqual({ text: "Up from 0 in the 30 days before", tone: "up" });
  });

  it("says when nothing moved, and nothing when a side is missing", () => {
    expect(versus(100, 100, 30)).toEqual({ text: "Same as the 30 days before", tone: "same" });
    expect(versus(0, 0, 30)?.tone).toBe("same");
    expect(versus(0.00301, 0.00302, 30, true)?.tone).toBe("same"); // both read 0.3%
    expect(versus(null, 100, 30)).toBeNull();
    expect(versus(100, null, 30)).toBeNull();
  });
});

describe("a post's results", () => {
  it("lists only the numbers the platform reported, in its own words", () => {
    expect(resultsOf("instagram", { likes: 10, comments: 2 })).toEqual([{ label: "likes", value: 10 }, { label: "comments", value: 2 }]);
    expect(resultsOf("x", { views: 900, likes: 4, comments: 1, reposts: 2, quotes: 1, saves: 3 })).toEqual([
      { label: "views", value: 900 },
      { label: "likes", value: 4 },
      { label: "replies", value: 1 },
      { label: "reposts", value: 3 },
      { label: "bookmarks", value: 3 },
    ]);
    expect(resultsOf("facebook", { likes: 7, shares: 1 }).map((r) => r.label)).toEqual(["reactions", "shares"]);
  });
});

describe("best times", () => {
  it("moves a UTC hour of the week into the viewer's weekday and 3-hour slot", () => {
    expect(localSlot(0, 0)).toEqual({ weekday: 0, slot: 0 }); // Monday midnight UTC
    expect(localSlot(0, -240)).toEqual({ weekday: 6, slot: 6 }); // Sunday 8pm in New York
    expect(localSlot(167, 60)).toEqual({ weekday: 0, slot: 0 }); // wraps into Monday
  });
});

describe("sorting posts", () => {
  const posts = [
    { id: "old", published_at: "2026-10-01T00:00:00Z", engagements: 90, engagement_rate: null },
    { id: "new", published_at: "2026-10-10T00:00:00Z", engagements: 10, engagement_rate: 0.02 },
    { id: "mid", published_at: "2026-10-05T00:00:00Z", engagements: 40, engagement_rate: 0.08 },
  ];
  it("by newest, engagements, or rate with unrated posts last", () => {
    expect(sortPosts(posts, "newest").map((p) => p.id)).toEqual(["new", "mid", "old"]);
    expect(sortPosts(posts, "engagements").map((p) => p.id)).toEqual(["old", "mid", "new"]);
    expect(sortPosts(posts, "rate").map((p) => p.id)).toEqual(["mid", "new", "old"]);
  });
});

describe("YouTube watch time", () => {
  it("says minutes watched the way people do", () => {
    expect(watchTime(45)).toBe("45 min");
    expect(watchTime(59.6)).toBe("60 min");
    expect(watchTime(60)).toBe("1 hr");
    expect(watchTime(750)).toBe("12.5 hr");
    expect(watchTime(74_400)).toBe("1,240 hr");
  });

  it("shows an average view as minutes and seconds", () => {
    expect(viewLength(42)).toBe("0:42");
    expect(viewLength(725.4)).toBe("12:05");
  });
});
