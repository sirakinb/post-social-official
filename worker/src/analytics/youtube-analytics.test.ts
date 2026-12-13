import { describe, expect, it } from "vitest";
import { TRAFFIC_SOURCES, pacificDay, reportRows, reportUrl } from "./youtube-analytics";

describe("YouTube Analytics reports", () => {
  it("asks for the signed-in channel, keeping YouTube's == and commas readable", () => {
    const url = reportUrl({ startDate: "2026-09-01", endDate: "2026-11-30", metrics: "views,shares", dimensions: "video", filters: "video==a-b_c1", sort: "-views", maxResults: 200 });
    expect(url).toBe("https://youtubeanalytics.googleapis.com/v2/reports?ids=channel==MINE&startDate=2026-09-01&endDate=2026-11-30&metrics=views,shares&dimensions=video&filters=video==a-b_c1&sort=-views&maxResults=200");
    expect(new URL(url).searchParams.get("filters")).toBe("video==a-b_c1");
    // What isn't given is left out.
    expect(reportUrl({ startDate: "2026-09-01", endDate: "2026-09-02", metrics: "views" })).not.toContain("dimensions");
  });

  it("reads rows by their column names, whatever order YouTube sends them in", () => {
    const body = { columnHeaders: [{ name: "day" }, { name: "shares" }, { name: "views" }], rows: [["2026-11-17", 4, 300], ["2026-11-18", 2, 250]] };
    expect(reportRows(body)).toEqual([{ day: "2026-11-17", shares: 4, views: 300 }, { day: "2026-11-18", shares: 2, views: 250 }]);
    // No data yet: YouTube leaves `rows` out altogether.
    expect(reportRows({ columnHeaders: [{ name: "views" }] })).toEqual([]);
    expect(reportRows(null)).toEqual([]);
    expect(reportRows({ error: { message: "Forbidden" } })).toEqual([]);
  });

  it("counts days the way YouTube does, in Pacific time", () => {
    expect(pacificDay(Date.parse("2026-12-08T07:30:00Z"))).toBe("2026-12-07"); // still the 7th in Los Angeles
    expect(pacificDay(Date.parse("2026-12-08T08:30:00Z"))).toBe("2026-12-08");
    expect(pacificDay(Date.parse("2026-07-01T06:30:00Z"))).toBe("2026-06-30"); // summer time
  });

  it("names the common traffic sources in plain words", () => {
    expect(TRAFFIC_SOURCES.YT_SEARCH).toBe("YouTube search");
    expect(TRAFFIC_SOURCES.SHORTS).toBe("Shorts feed");
  });
});
