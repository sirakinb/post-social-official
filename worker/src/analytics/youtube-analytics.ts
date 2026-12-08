// YouTube Analytics reports (youtubeanalytics.googleapis.com), shared by the per-post reads
// and the whole-channel reads. Google's authorization guide says the permission Post Social
// already asks for where YouTube stats are on (youtube.readonly) covers every report without
// revenue in it. The numbers arrive two to three days late and are counted in Pacific days.
export const YOUTUBE_ANALYTICS = "https://youtubeanalytics.googleapis.com/v2/reports";
// Before YouTube existed: a start date that makes a report cover a video's whole life.
export const YOUTUBE_EPOCH = "2005-02-14";

// The day in Pacific time, as YouTube counts days (YYYY-MM-DD).
export const pacificDay = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);

// A report for the signed-in channel. Values are joined as YouTube expects (== and commas
// stay as they are).
export function reportUrl(params: { startDate: string; endDate: string; metrics: string; dimensions?: string; filters?: string; sort?: string; maxResults?: number }) {
  const parts = Object.entries({ ids: "channel==MINE", ...params }).filter(([, value]) => value !== undefined && value !== "");
  return `${YOUTUBE_ANALYTICS}?${parts.map(([key, value]) => `${key}=${encodeURIComponent(String(value)).replace(/%3D/g, "=").replace(/%2C/g, ",")}`).join("&")}`;
}

// A report's rows as objects keyed by column name. The columns are read from the header row,
// never assumed, and a report with no data has no rows at all.
export function reportRows(body: unknown): Array<Record<string, string | number>> {
  const table = (body ?? {}) as { columnHeaders?: Array<{ name?: unknown }>; rows?: unknown };
  const names = Array.isArray(table.columnHeaders) ? table.columnHeaders.map((h) => String(h?.name ?? "")) : [];
  if (!names.length || !Array.isArray(table.rows)) return [];
  return (table.rows as unknown[]).filter(Array.isArray).map((row) => Object.fromEntries(names.map((name, i) => [name, (row as Array<string | number>)[i]])));
}

export const numberOf = (value: unknown) => (value === undefined || value === null || value === "" || Number.isNaN(Number(value)) ? undefined : Number(value));

// How viewers found the videos, in plain words (insightTrafficSourceType).
export const TRAFFIC_SOURCES: Record<string, string> = {
  YT_SEARCH: "YouTube search",
  RELATED_VIDEO: "Suggested videos",
  SUBSCRIBER: "Home and subscriptions",
  SHORTS: "Shorts feed",
  SHORTS_CONTENT_LINKS: "Links in Shorts",
  SOUND_PAGE: "Shorts sound pages",
  VIDEO_REMIXES: "Remixes",
  EXT_URL: "Other websites",
  NO_LINK_OTHER: "Direct or unknown",
  NO_LINK_EMBEDDED: "Embedded players",
  PLAYLIST: "Playlists",
  YT_CHANNEL: "Channel page",
  YT_OTHER_PAGE: "Other YouTube pages",
  NOTIFICATION: "Notifications",
  END_SCREEN: "End screens",
  ANNOTATION: "Cards and annotations",
  HASHTAGS: "Hashtag pages",
  ADVERTISING: "Ads",
  PROMOTED: "YouTube promotion",
  LIVE_REDIRECT: "Live redirects",
  PRODUCT_PAGE: "Product pages",
  WATCH_WITH: "Watch With",
  CAMPAIGN_CARD: "Campaign cards",
};
