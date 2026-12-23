import { describe, expect, it } from "vitest";
import type { Sql } from "../../../backend/lib/access";
import type { MetricsResult } from "./platforms";
import type { PublicPostResult } from "./public";
import { fillGaps, runMetricsSweep, type MetricsDeps } from "./runner";

const NOW = Date.parse("2026-10-16T12:00:00Z");
const row = (platform: string, over: Record<string, unknown> = {}) => ({ destination_id: "d1", workspace_id: "w1", connected_account_id: "a1", platform, published_at: new Date(NOW - 2 * 3600_000).toISOString(), ...over });

// A stand-in database: answers the sweep's reads and records its writes.
function fakeSql(platform: string, target: { platform_request_id: string | null; live_url: string | null }, claim: Record<string, unknown> = {}, othersReadable = true) {
  const writes: Array<{ query: string; params: unknown[] }> = [];
  let claimed: unknown[] = [];
  const sql = (async (query: string, params: unknown[]) => {
    if (query.includes("claim_metrics_to_fetch")) {
      claimed = params[0] as unknown[];
      return [row(platform, claim)];
    }
    if (query.includes("AS confirmed")) return [{ confirmed: othersReadable }];
    if (query.includes("FROM public.destinations d JOIN")) return [{ ...target, media_type: null, display_name: "Maker" }];
    if (query.includes("reserve_platform_call")) return [{ reserve_platform_call: null }];
    writes.push({ query, params });
    return [];
  }) as Sql;
  return { sql, writes, claimed: () => claimed };
}

const saved = (writes: Array<{ query: string; params: unknown[] }>) => writes.find((w) => w.query.includes("UPDATE public.post_metrics SET views = coalesce($2, views)"));
const officialResult = (r: Partial<MetricsResult>): MetricsResult => ({ extra: {}, unavailable: [], ...r });
const publicResult = (r: Partial<PublicPostResult>): PublicPostResult => ({ extra: {}, unavailable: [], ...r });

function deps(db: ReturnType<typeof fakeSql>, extra: Partial<MetricsDeps>): MetricsDeps {
  return { sql: db.sql, setting: () => undefined as never, platforms: [], now: () => NOW, ...extra } as MetricsDeps;
}

describe("stats sweep sources", () => {
  it("reads a public-only platform from its public page and saves the author's followers", async () => {
    const db = fakeSql("instagram", { platform_request_id: "ig1", live_url: "https://instagram.com/p/1" });
    let readUrl = "";
    await runMetricsSweep(deps(db, {
      publicPlatforms: ["instagram"],
      publicApiKey: "k",
      publicReaders: { instagram: async (_c, url) => ((readUrl = url), publicResult({ likes: 10, comments: 2, followers: 900 })) },
    }));
    expect(db.claimed()).toEqual(["instagram"]);
    expect(readUrl).toBe("https://instagram.com/p/1");
    const w = saved(db.writes)!;
    expect(w.params[2]).toBe(10);
    expect(w.params.at(-3)).toBe("public");
    // Public cadence: 3 hours on the first day.
    expect(w.params[10]).toBe(new Date(NOW + 3 * 3600_000).toISOString());
    const followers = db.writes.find((x) => x.query.includes("account_follower_days"))!;
    expect(followers.params).toEqual(["a1", "w1", 900]);
  });

  it("doesn't save a public 0 over an account that had followers", async () => {
    const db = fakeSql("instagram", { platform_request_id: "ig1", live_url: "https://instagram.com/p/1" });
    const sql = (async (query: string, params: unknown[]) => (query.startsWith("SELECT followers") ? [{ followers: "63" }] : db.sql(query, params))) as typeof db.sql;
    await runMetricsSweep({ ...deps(db, {
      publicPlatforms: ["instagram"],
      publicApiKey: "k",
      publicReaders: { instagram: async () => publicResult({ likes: 10, followers: 0 }) },
    }), sql });
    expect(saved(db.writes)).toBeTruthy(); // the post's own numbers are still kept
    expect(db.writes.find((x) => x.query.includes("INSERT INTO public.account_follower_days"))).toBeUndefined();
  });

  it("learns a YouTube channel's handle from its post's page, replacing only the placeholder", async () => {
    const db = fakeSql("youtube", { platform_request_id: "v1", live_url: "https://www.youtube.com/shorts/v1" });
    await runMetricsSweep(deps(db, {
      publicPlatforms: ["youtube"],
      publicApiKey: "k",
      publicReaders: { youtube: async () => publicResult({ views: 300, likes: 9, comments: 1, handle: "maker" }) },
    }));
    const learned = db.writes.find((w) => w.query.includes("UPDATE public.connected_accounts SET handle"))!;
    expect(learned.params).toEqual(["a1", "maker"]);
    expect(learned.query).toContain("IN ('', 'youtube')");
  });

  it("reads X officially on the lean schedule (weekly after day one), not the 6-hourly one", async () => {
    const db = fakeSql("x", { platform_request_id: "185", live_url: "https://x.com/maker/status/185" });
    const threeDaysOld = (async (query: string, params: unknown[]) =>
      query.includes("claim_metrics_to_fetch") ? [{ ...row("x"), published_at: new Date(NOW - 3 * 24 * 3600_000).toISOString() }] : db.sql(query, params)) as Sql;
    await runMetricsSweep(deps({ ...db, sql: threeDaysOld }, {
      platforms: ["x"],
      fetchers: { x: async (c) => (c.platformId === "185" ? officialResult({ views: 500, likes: 12 }) : officialResult({})) },
    }));
    const w = saved(db.writes)!;
    expect(w.params[1]).toBe(500);
    expect(w.params.at(-3)).toBe("official");
    expect(w.params[10]).toBe(new Date(NOW + 7 * 24 * 3600_000).toISOString());
  });

  it("without the ScrapeCreators key, public platforms aren't claimed at all", async () => {
    const db = fakeSql("instagram", { platform_request_id: "ig1", live_url: "u" });
    const n = await runMetricsSweep(deps(db, { publicPlatforms: ["instagram"], publicApiKey: null }));
    expect(n).toBe(0);
    expect(db.claimed()).toEqual([]);
  });

  it("falls back to the public page when the official read fails", async () => {
    const db = fakeSql("tiktok", { platform_request_id: "v1", live_url: "https://tiktok.com/v/1" });
    await runMetricsSweep(deps(db, {
      platforms: ["tiktok"],
      publicPlatforms: ["tiktok"],
      publicApiKey: "k",
      fetchers: { tiktok: async () => { throw new Error("access_token_invalid"); } },
      publicReaders: { tiktok: async () => publicResult({ views: 500, likes: 20 }) },
    }));
    const w = saved(db.writes)!;
    expect(w.params[1]).toBe(500);
    expect(w.params.at(-3)).toBe("public");
  });

  describe("a post the platform can't find", () => {
    const gone = (claim: Record<string, unknown> = {}, othersReadable = true) => {
      const db = fakeSql("tiktok", { platform_request_id: "v1", live_url: "u" }, claim, othersReadable);
      let publicReads = 0;
      const run = () => runMetricsSweep(deps(db, {
        platforms: ["tiktok"],
        publicPlatforms: ["tiktok"],
        publicApiKey: "k",
        fetchers: { tiktok: async () => { throw new Error("video_not_found"); } },
        publicReaders: { tiktok: async () => ((publicReads++), publicResult({})) },
      }));
      return { db, run, publicReads: () => publicReads };
    };

    it("is asked for again a day later, without spending a public read or touching its numbers", async () => {
      const { db, run, publicReads } = gone();
      await run();
      expect(publicReads()).toBe(0);
      expect(db.writes).toHaveLength(1);
      expect(db.writes[0].query).toContain("missing_since = now()");
      expect(db.writes[0].query).not.toContain("gone_at");
      expect(db.writes[0].params).toEqual(["d1", new Date(NOW + 24 * 3600_000).toISOString(), "TikTok couldn't find this post. Checking again tomorrow."]);
    });

    it("counts as gone on the second answer: it stops checking and says so", async () => {
      const { db, run } = gone({ missing_since: new Date(NOW - 25 * 3600_000).toISOString() });
      await run();
      const write = db.writes.at(-1)!;
      expect(write.query).toContain("gone_at = now(), next_fetch_at = NULL");
      expect(String(write.params[1])).toMatch(/no longer on TikTok/);
    });

    it("isn't called gone when every post on the account went missing at once", async () => {
      const { db, run } = gone({ missing_since: new Date(NOW - 25 * 3600_000).toISOString() }, false);
      await run();
      expect(db.writes).toHaveLength(1);
      expect(db.writes[0].query).not.toContain("gone_at");
      expect(db.writes[0].params.slice(0, 2)).toEqual(["d1", new Date(NOW + 24 * 3600_000).toISOString()]);
    });
  });

  describe("a read that brings less than was stored", () => {
    it("never blanks a number already read, and a read that brought nothing isn't recorded as one", async () => {
      const db = fakeSql("youtube", { platform_request_id: "v1", live_url: "u" });
      // The call was refused: every number is missing.
      await runMetricsSweep(deps(db, { platforms: ["youtube"], fetchers: { youtube: async () => officialResult({ unavailable: ["views", "likes", "comments"] }) } }));
      const w = saved(db.writes)!;
      for (const column of ["views", "likes", "comments", "shares", "saves", "reposts", "quotes"]) expect(w.query).toContain(`${column} = coalesce(`);
      expect(w.query).toContain("extra = extra || $9::jsonb");
      expect(w.query).toContain("fetched_at = CASE WHEN $15::boolean OR fetched_at IS NULL THEN now() ELSE fetched_at END");
      // No day is written for a read that brought nothing.
      expect(w.query).toContain("WHERE $15::boolean");
      expect(w.params.at(-2)).toBe(false);
      const some = fakeSql("youtube", { platform_request_id: "v1", live_url: "u" });
      await runMetricsSweep(deps(some, { platforms: ["youtube"], fetchers: { youtube: async () => officialResult({ views: 3 }) } }));
      expect(saved(some.writes)!.params.at(-2)).toBe(true);
      // A successful read clears an earlier "couldn't find it".
      expect(saved(some.writes)!.query).toContain("missing_since = NULL, gone_at = NULL");
    });

    it("keeps the official schedule when a public read stands in for an official one that failed", async () => {
      const old = { published_at: new Date(NOW - 40 * 86_400_000).toISOString() };
      const db = fakeSql("tiktok", { platform_request_id: "v1", live_url: "https://tiktok.com/v/1" }, old);
      await runMetricsSweep(deps(db, {
        platforms: ["tiktok"], publicPlatforms: ["tiktok"], publicApiKey: "k",
        fetchers: { tiktok: async () => { throw new Error("HTTP 500"); } },
        publicReaders: { tiktok: async () => publicResult({ views: 500 }) },
      }));
      // 40 days old: a public-only post would stop being read; this one is read again in a week.
      expect(saved(db.writes)!.params[10]).toBe(new Date(NOW + 7 * 86_400_000).toISOString());
      // A platform read only from public pages still stops at 30 days.
      const publicOnly = fakeSql("tiktok", { platform_request_id: "v1", live_url: "https://tiktok.com/v/1" }, old);
      await runMetricsSweep(deps(publicOnly, { publicPlatforms: ["tiktok"], publicApiKey: "k", publicReaders: { tiktok: async () => publicResult({ views: 500 }) } }));
      expect(saved(publicOnly.writes)!.params[10]).toBeNull();
    });
  });

  it("fills numbers the official read lacks from the public page, marked mixed", async () => {
    const db = fakeSql("facebook", { platform_request_id: "p1", live_url: "u" });
    await runMetricsSweep(deps(db, {
      platforms: ["facebook"],
      publicPlatforms: ["facebook"],
      publicApiKey: "k",
      fetchers: { facebook: async () => officialResult({ likes: 5, comments: 1, shares: 0, unavailable: ["views"] }) },
      publicReaders: { facebook: async () => publicResult({ views: 70, likes: 99 }) },
    }));
    const w = saved(db.writes)!;
    expect(w.params[1]).toBe(70); // views from the public page
    expect(w.params[2]).toBe(5); // likes stay official
    expect(w.params.at(-3)).toBe("mixed");
    // Official cadence: hourly on the first day.
    expect(w.params[10]).toBe(new Date(NOW + 3600_000).toISOString());
  });

  it("doesn't spend a public read on gaps the public page can't fill", async () => {
    const db = fakeSql("instagram", { platform_request_id: "ig1", live_url: "u" });
    let publicReads = 0;
    await runMetricsSweep(deps(db, {
      platforms: ["instagram"],
      publicPlatforms: ["instagram"],
      publicApiKey: "k",
      fetchers: { instagram: async () => officialResult({ likes: 5, comments: 1, unavailable: ["shares", "saves"] }) },
      publicReaders: { instagram: async () => ((publicReads++), publicResult({})) },
    }));
    expect(publicReads).toBe(0);
    expect(saved(db.writes)!.params.at(-3)).toBe("official");
  });
});

describe("official stats for listed workspaces (preview)", () => {
  const preview = { platforms: ["threads" as const], workspaces: ["w1"] };

  it("reads a listed workspace's post through the platform's own API", async () => {
    const db = fakeSql("threads", { platform_request_id: "t1", live_url: "u" });
    let publicReads = 0;
    await runMetricsSweep(deps(db, {
      preview,
      publicPlatforms: ["threads"],
      publicApiKey: "k",
      fetchers: { threads: async () => officialResult({ views: 40, likes: 3, comments: 1, reposts: 0, quotes: 0, shares: 0 }) },
      publicReaders: { threads: async () => ((publicReads++), publicResult({})) },
    }));
    expect(publicReads).toBe(0);
    const w = saved(db.writes)!;
    expect(w.params[1]).toBe(40);
    expect(w.params.at(-3)).toBe("official");
  });

  it("keeps everyone else on the public page", async () => {
    const db = fakeSql("threads", { platform_request_id: "t1", live_url: "u" });
    let officialReads = 0;
    await runMetricsSweep(deps(db, {
      preview: { ...preview, workspaces: ["someone-else"] },
      publicPlatforms: ["threads"],
      publicApiKey: "k",
      fetchers: { threads: async () => ((officialReads++), officialResult({})) },
      publicReaders: { threads: async () => publicResult({ likes: 8 }) },
    }));
    expect(officialReads).toBe(0);
    expect(saved(db.writes)!.params.at(-3)).toBe("public");
  });

  it("claims preview platforms, and leaves other workspaces' posts for later when there's no public read", async () => {
    const db = fakeSql("threads", { platform_request_id: "t1", live_url: "u" });
    await runMetricsSweep(deps(db, { preview: { ...preview, workspaces: ["someone-else"] } }));
    expect(db.claimed()).toEqual(["threads"]);
    expect(saved(db.writes)).toBeUndefined();
    const later = db.writes.find((w) => w.query.includes("next_fetch_at = $2"))!;
    expect(later.params[1]).toBe(new Date(NOW + 24 * 3600_000).toISOString());
    expect(later.params[2]).toBeNull();
  });
});

describe("fillGaps", () => {
  it("keeps official numbers and only fills missing ones", () => {
    const { result, filled } = fillGaps(officialResult({ likes: 1, unavailable: ["views", "saves"] }), publicResult({ likes: 50, views: 9 }));
    expect(filled).toBe(true);
    expect(result).toMatchObject({ likes: 1, views: 9, unavailable: ["saves"] });
  });
});

describe("TikTok posts without a public link yet", () => {
  const statusHttp = (data: Record<string, unknown>) => {
    const calls: string[] = [];
    const http = (async (url: string, init?: RequestInit) => {
      calls.push(`${url} ${init?.body ?? ""}`);
      return new Response(JSON.stringify({ data, error: { code: "ok" } }), { status: 200 });
    }) as typeof fetch;
    return { http, calls };
  };
  const base = { publicPlatforms: ["tiktok"] as never, publicApiKey: "k", token: async () => "tok" };

  it("asks TikTok for the post's id, saves its link, then reads its stats", async () => {
    const db = fakeSql("tiktok", { platform_request_id: "v_pub_file~v2-1", live_url: null });
    const sql = db.sql;
    db.sql = (async (q: string, p: unknown[]) => (q.includes("FROM public.destinations d JOIN") ? [{ platform_request_id: "v_pub_file~v2-1", live_url: null, media_type: null, display_name: "Maker", privacy_level: "PUBLIC_TO_EVERYONE", handle: "maker" }] : sql(q, p))) as Sql;
    const { http, calls } = statusHttp({ status: "PUBLISH_COMPLETE", publicaly_available_post_id: [7123] });
    let readUrl = "";
    await runMetricsSweep(deps(db, { ...base, http, publicReaders: { tiktok: async (_c, url) => ((readUrl = url), publicResult({ views: 9 })) } }));
    expect(calls[0]).toContain("/post/publish/status/fetch/");
    expect(calls[0]).toContain("v_pub_file~v2-1");
    expect(readUrl).toBe("https://www.tiktok.com/@maker/video/7123");
    const link = db.writes.find((w) => w.query.includes("SET live_url"));
    expect(link?.params).toEqual(["d1", "https://www.tiktok.com/@maker/video/7123", "7123"]);
    expect(saved(db.writes)?.params[1]).toBe(9);
  });

  it("keeps TikTok's 19-digit post id exact when saving the link", async () => {
    const db = fakeSql("tiktok", { platform_request_id: "v_pub_file~v2-1", live_url: null });
    const sql = db.sql;
    db.sql = (async (q: string, p: unknown[]) => (q.includes("FROM public.destinations d JOIN") ? [{ platform_request_id: "v_pub_file~v2-1", live_url: null, media_type: null, display_name: "Maker", privacy_level: "PUBLIC_TO_EVERYONE", handle: "maker" }] : sql(q, p))) as Sql;
    const http = (async () => new Response('{"data":{"status":"PUBLISH_COMPLETE","publicaly_available_post_id":[7698502021669784846]},"error":{"code":"ok"}}')) as unknown as typeof fetch;
    await runMetricsSweep(deps(db, { ...base, http, publicReaders: { tiktok: async () => publicResult({ views: 9 }) } }));
    const link = db.writes.find((w) => w.query.includes("SET live_url"));
    expect(link?.params).toEqual(["d1", "https://www.tiktok.com/@maker/video/7698502021669784846", "7698502021669784846"]);
  });

  const stub = (target: Record<string, unknown>) => {
    const db = fakeSql("tiktok", { platform_request_id: null, live_url: null });
    const sql = db.sql;
    db.sql = (async (q: string, p: unknown[]) => (q.includes("FROM public.destinations d JOIN") ? [{ platform_request_id: "v_inbox_file~1", live_url: null, media_type: null, display_name: "Maker", privacy_level: null, handle: "maker", ...target }] : sql(q, p))) as Sql;
    return db;
  };
  const stopped = (db: ReturnType<typeof fakeSql>) => db.writes.find((w) => w.query.includes("SET next_fetch_at"))?.params;

  it("keeps checking an inbox draft until the creator posts it", async () => {
    const db = stub({});
    await runMetricsSweep(deps(db, { ...base, http: statusHttp({ status: "SEND_TO_USER_INBOX" }).http, publicReaders: { tiktok: async () => { throw new Error("should not read"); } } }));
    const [, at, error] = stopped(db)!;
    expect(at).toBe(new Date(NOW + 6 * 3600_000).toISOString());
    expect(error).toBe("Waiting for TikTok to make this post public.");
  });

  it("stops for private posts and placeholder usernames without asking TikTok", async () => {
    for (const target of [{ privacy_level: "SELF_ONLY" }, { handle: "tiktok" }]) {
      const db = stub(target);
      const { http, calls } = statusHttp({});
      await runMetricsSweep(deps(db, { ...base, http }));
      expect(calls).toHaveLength(0);
      expect(stopped(db)?.[1]).toBeNull();
    }
  });
});
