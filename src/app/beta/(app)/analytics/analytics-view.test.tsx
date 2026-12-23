import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildDashboard, type PostRow } from "../../../../../backend/lib/analytics-dashboard";
import { AccountTable, AnalyticsView, localTimeGrid, type AnalyticsData, type Tab } from "./analytics-view";

const NOW = Date.parse("2026-10-16T12:00:00Z");
const DAY = 86_400_000;
const row = (id: string, over: Partial<PostRow>): PostRow => ({
  destination_id: id,
  post_id: `p-${id}`,
  platform: "instagram",
  connected_account_id: "ig",
  published_at: new Date(NOW - 2 * DAY).toISOString(),
  caption: `Caption ${id}`,
  live_url: "https://instagram.com/p/1",
  account: "Maker",
  format: "photo",
  source: "public",
  fetched_at: new Date(NOW).toISOString(),
  next_fetch_at: null,
  ...over,
});

const dashboard = buildDashboard({
  now: NOW,
  days: 30,
  refreshesUsed: 0,
  history: [],
  accounts: [
    { id: "ig", platform: "instagram", display_name: "Maker IG", handle: "maker", avatar_url: null },
    { id: "x", platform: "x", display_name: "Maker X", handle: "@makerx", avatar_url: null },
  ],
  followers: [
    { connected_account_id: "ig", day: "2026-10-01", followers: 900, source: "public" },
    { connected_account_id: "ig", day: "2026-10-16", followers: 1000, source: "public" },
  ],
  posts: [
    row("ig1", { likes: 40, comments: 10 }),
    row("x1", { platform: "x", connected_account_id: "x", account: "Maker X", format: "text", views: 900, likes: 4, comments: 1, reposts: 2, quotes: 0, saves: 3 }),
  ],
});
const data: AnalyticsData = { ...dashboard, period: "last_30_days", platforms: [{ platform: "instagram", platform_name: "Instagram" }, { platform: "x", platform_name: "X" }] };

const view = (tab: Tab, showSources = false) =>
  render(<AnalyticsView data={{ ...data, posts: [] }} postCount={data.posts.length} tab={tab} query={tab === "overview" ? {} : { tab }} posts={data.posts} topPosts={data.posts} showSources={showSources} />);

describe("official numbers on the Analytics page", () => {
  const official = buildDashboard({
    now: NOW, days: 30, refreshesUsed: 0, history: [],
    accounts: [{ id: "ig", platform: "instagram", display_name: "Maker IG", handle: "maker", avatar_url: null }],
    followers: [],
    posts: [
      row("o1", { platform: "facebook", account: "Maker Page", likes: 9, comments: 2, shares: 1, views: 500, source: "official" }),
      row("o2", { likes: 7, comments: 1, views: 300, saves: 2, shares: 1, reach: 260, source: "official" }),
      row("p1", { likes: 3, comments: 0 }),
    ],
  });
  const officialData: AnalyticsData = { ...official, period: "last_30_days", platforms: [{ platform: "instagram", platform_name: "Instagram" }, { platform: "facebook", platform_name: "Facebook Pages" }] };
  const show = (tab: Tab, showSources = false) =>
    render(<AnalyticsView data={{ ...officialData, posts: [] }} postCount={officialData.posts.length} tab={tab} query={{ tab }} posts={officialData.posts} topPosts={officialData.posts} showSources={showSources} />);

  it("shows reach on the post that has it, and no total while other posts lack it", () => {
    show("overview");
    expect(screen.queryByText("Reach")).not.toBeInTheDocument();
    expect(screen.getAllByText("reached")).toHaveLength(1);
    expect(screen.getAllByText("reached")[0].textContent).toBe("260 reached");
  });

  it("shows the reach total when every post reports reach", () => {
    const all = buildDashboard({
      now: NOW, days: 30, refreshesUsed: 0, history: [], followers: [],
      accounts: [{ id: "ig", platform: "instagram", display_name: "Maker IG", handle: "maker", avatar_url: null }],
      posts: [row("a1", { likes: 1, views: 90, reach: 60, source: "official" }), row("a2", { likes: 2, views: 50, reach: 40, source: "official" })],
    });
    const allData: AnalyticsData = { ...all, period: "last_30_days", platforms: [{ platform: "instagram", platform_name: "Instagram" }] };
    render(<AnalyticsView data={{ ...allData, posts: [] }} postCount={2} tab="overview" query={{ tab: "overview" }} posts={allData.posts} topPosts={allData.posts} showSources={false} />);
    expect(screen.getByText("Reach")).toBeInTheDocument();
    expect(screen.getByText("100")).toBeInTheDocument();
  });

  it("says which platform reported official numbers, and leaves public numbers unlabelled", () => {
    show("posts");
    expect(screen.getByText(/From Facebook/)).toBeInTheDocument();
    expect(screen.getByText(/From Instagram/)).toBeInTheDocument();
    expect(screen.getAllByText(/From (Facebook|Instagram)/)).toHaveLength(2);
  });

  it("admins see where every number came from instead", () => {
    show("posts", true);
    expect(screen.queryByText(/From Facebook/)).toBeNull();
    expect(screen.getAllByText(/Official/).length).toBeGreaterThan(0);
  });
});

describe("Analytics page", () => {
  it("has four tabs and platform filters that keep the current tab", () => {
    view("posts");
    const tabs = screen.getByRole("navigation", { name: "Analytics sections" });
    expect(within(tabs).getAllByRole("link").map((l) => l.textContent)).toEqual(["Overview", "Posts", "Growth", "Best times"]);
    expect(within(tabs).getByRole("link", { name: "Posts" })).toHaveAttribute("aria-current", "page");
    const x = screen.getAllByRole("link").find((l) => l.textContent === "X");
    expect(x).toHaveAttribute("href", "/beta/analytics?tab=posts&platform=x");
  });

  it("overview shows totals and every account, with no dashes for missing numbers", () => {
    const { container } = view("overview");
    expect(screen.getAllByText("Engagement rate")[0]).toBeInTheDocument();
    expect(screen.getByText("Maker IG")).toBeInTheDocument();
    expect(screen.getByText("@makerx")).toBeInTheDocument();
    expect(screen.getByText("Counting")).toBeInTheDocument(); // X has no follower count yet
    expect(container.textContent).not.toMatch(/—/);
  });

  it("labels follower change as such, and says when counting started inside the period", () => {
    view("overview");
    expect(dashboard.summary.follower_change_since).toBe("2026-10-01");
    expect(screen.getByText("+100 since Oct 1")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Follower change" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Last 30 days" })).toBeNull();
    expect(screen.getByText("since Oct 1")).toBeInTheDocument();
  });

  it("says a YouTube channel is counted after its first video, until its channel is known", () => {
    const yt = { ...data.accounts.find((a) => a.id === "x")!, id: "yt", platform: "youtube" as const, handle: null, followers: null };
    render(<AccountTable accounts={[yt]} showSources={false} />);
    expect(screen.getByText("After your first video")).toBeInTheDocument();
  });

  it("hides where numbers came from unless the viewer may see it", () => {
    view("overview");
    expect(screen.queryByRole("columnheader", { name: "Data" })).toBeNull();
    expect(screen.queryByText(/Public/)).toBeNull();
  });

  it("shows the Data column on dev and to admins", () => {
    view("overview", true);
    expect(screen.getByRole("columnheader", { name: "Data" })).toBeInTheDocument();
  });

  it("a post whose numbers haven't been read says so, and still counts as a post", () => {
    const built = buildDashboard({ now: NOW, days: 30, refreshesUsed: 0, history: [], accounts: [{ id: "ig", platform: "instagram", display_name: "Maker IG", handle: "maker", avatar_url: null }], followers: [],
      posts: [row("read", { likes: 4 }), row("unread", { fetched_at: null, caption: "Just went out" })] });
    const d: AnalyticsData = { ...built, period: "last_30_days", platforms: [{ platform: "instagram", platform_name: "Instagram" }] };
    render(<AnalyticsView data={{ ...d, posts: [] }} postCount={d.posts.length} tab="posts" query={{ tab: "posts" }} posts={d.posts} topPosts={d.posts} showSources={false} />);
    expect(screen.getByText("Posts · 2")).toBeTruthy();
    expect(within(screen.getByText("Just went out").closest("li")!).getByText("No numbers read yet")).toBeTruthy();
    expect(screen.getAllByText("No numbers read yet")).toHaveLength(1);
  });

  it("each post lists only its own platform's results", () => {
    view("posts");
    const lists = screen.getAllByRole("list", { name: "Results" });
    const ig = lists.find((l) => l.textContent?.includes("comments"))!;
    const x = lists.find((l) => l.textContent?.includes("views"))!;
    expect(within(ig).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["40 likes", "10 comments"]);
    expect(within(x).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["900 views", "4 likes", "1 replies", "2 reposts", "3 bookmarks"]);
  });

  it("engagement shows one measure at a time as weekly bars, split by type", () => {
    view("overview");
    const measures = screen.getByRole("group", { name: "Measure" });
    expect(within(measures).getAllByRole("button").map((b) => b.textContent)).toEqual(["Engagements", "Views", "Engagement rate"]);
    expect(within(measures).getByRole("button", { name: "Engagements" })).toHaveAttribute("aria-pressed", "true");
    const chart = screen.getByRole("img", { name: "Engagements by week" });
    // This week: Instagram 40 likes + 10 comments, X 4 likes + 1 reply + 2 reposts + 3 bookmarks.
    expect(within(chart).getByLabelText(/^Week of Oct 12: 44 likes, 11 comments, 2 reposts & shares, 3 saves$/)).toBeInTheDocument();
    fireEvent.click(within(measures).getByRole("button", { name: "Views" }));
    expect(screen.getByRole("img", { name: "Views by week" })).toBeInTheDocument();
    expect(screen.getByText("Highest week 900")).toBeInTheDocument();
  });

  it("growth shows accounts with counts, and best times fills in from rated posts", () => {
    view("growth");
    expect(screen.getByText("Maker IG")).toBeInTheDocument();
    expect(screen.queryByText("Maker X")).toBeNull();
  });

  it("best times shows the best slot so far", () => {
    view("best-times");
    expect(screen.getByText(/Your best slot so far is/)).toBeInTheDocument();
  });
});

describe("whole-account analytics on the Analytics page", () => {
  const whole = buildDashboard({
    now: NOW, days: 30, refreshesUsed: 0, history: [],
    accounts: [
      { id: "ig", platform: "instagram", display_name: "Maker IG", handle: "maker", avatar_url: null },
      { id: "x", platform: "x", display_name: "Maker X", handle: "makerx", avatar_url: null },
    ],
    followers: [{ connected_account_id: "ig", day: "2026-10-16", followers: 1000, source: "official" }],
    posts: [row("outside:1", { post_id: "", caption: "Made in the app", likes: 12, source: "official", outside: true })],
    insights: [
      { connected_account_id: "ig", day: "2026-10-15", views: 2500, reach: 800, profile_views: 41, interactions: 120, engaged: null },
      { connected_account_id: "ig", day: "2026-10-14", views: 1500, reach: 600, profile_views: 9, interactions: 30, engaged: null },
    ],
    audiences: [{ connected_account_id: "ig", breakdowns: { country: [{ label: "US", value: 300 }, { label: "NG", value: 100 }], gender: [{ label: "F", value: 3 }, { label: "M", value: 1 }] }, fetched_at: "2026-10-15T00:00:00Z" }],
  });
  const wholeData: AnalyticsData = { ...whole, period: "last_30_days", platforms: [{ platform: "instagram", platform_name: "Instagram" }, { platform: "x", platform_name: "X" }] };
  const show = (tab: Tab) => render(<AnalyticsView data={{ ...wholeData, posts: [] }} postCount={wholeData.posts.length} tab={tab} query={{ tab }} posts={wholeData.posts} topPosts={wholeData.posts} showSources={false} />);

  it("marks posts made outside Post Social", () => {
    show("posts");
    expect(screen.getByText(/Posted outside Post Social/)).toBeTruthy();
  });

  it("shows each account's own activity, only for accounts that have it", () => {
    show("overview");
    const card = screen.getByText("Account activity").closest("section")!;
    const table = within(card).getByRole("table");
    expect(within(table).getByText("Maker IG")).toBeTruthy();
    expect(within(table).queryByText("Maker X")).toBeNull();
    expect(within(table).getByText("4,000")).toBeTruthy(); // views added up
    expect(within(table).getByText("700")).toBeTruthy(); // reach per day, averaged
    expect(within(table).getByText("50")).toBeTruthy(); // profile visits
  });

  it("shows the audience on the Growth tab", () => {
    show("growth");
    expect(screen.getByText("Audience")).toBeTruthy();
    expect(screen.getByText("Top countries")).toBeTruthy();
    expect(screen.getAllByText("75%")).toHaveLength(2); // US, and women
    expect(screen.getByText("Women")).toBeTruthy();
  });

  it("lets a card left alone in its row take the whole row, so no empty half shows", () => {
    show("growth");
    const audience = screen.getByText("Top countries").closest("li")!;
    expect(audience.parentElement!.className).toContain("lg:grid-cols-2");
    expect(audience.className).toContain("lg:last:odd:col-span-2");
    const followers = audience.closest("section, div")!.ownerDocument.querySelector("ul.sm\\:grid-cols-2 > li")!;
    expect(followers.className).toContain("sm:last:odd:col-span-2");
  });
});

// The page has to say what it is showing: which days, what each section means, which account.
describe("a page that explains itself", () => {
  // Two Instagram accounts with the same name, one counted for 40 days and one for 3.
  const followers = [
    { connected_account_id: "a", day: "2026-09-06", followers: 880, source: "official" as const },
    { connected_account_id: "a", day: "2026-09-16", followers: 900, source: "official" as const },
    { connected_account_id: "a", day: "2026-10-09", followers: 960, source: "official" as const },
    { connected_account_id: "a", day: "2026-10-15", followers: 990, source: "official" as const },
    { connected_account_id: "a", day: "2026-10-16", followers: 1000, source: "official" as const },
    { connected_account_id: "b", day: "2026-10-14", followers: 50, source: "official" as const },
    { connected_account_id: "b", day: "2026-10-16", followers: 53, source: "official" as const },
  ];
  const build = (days: number) => {
    const built = buildDashboard({
      now: NOW, days, refreshesUsed: 0, history: [],
      accounts: [
        { id: "b", platform: "instagram", display_name: "Aki", handle: "buildwithaki", avatar_url: null },
        { id: "a", platform: "instagram", display_name: "Aki", handle: "sirakinb", avatar_url: null },
      ],
      followers,
      posts: [
        row("a1", { connected_account_id: "a", account: "Aki", likes: 4, source: "official" }),
        row("a2", { connected_account_id: "a", account: "Aki", likes: 2, published_at: new Date(NOW - 2 * DAY + 60_000).toISOString(), source: "official" }),
        row("a3", { connected_account_id: "a", account: "Aki", likes: 3, published_at: new Date(NOW - 2 * DAY + 120_000).toISOString(), source: "official" }),
        row("b1", { connected_account_id: "b", account: "Aki", likes: 20, published_at: new Date(NOW - 4 * DAY).toISOString(), source: "official" }),
      ],
    });
    return { ...built, period: `last_${days}_days`, platforms: [{ platform: "instagram" as const, platform_name: "Instagram" }, { platform: "x" as const, platform_name: "X" }] } satisfies AnalyticsData;
  };
  const show = (tab: Tab, days = 30) => {
    const built = build(days);
    return render(<AnalyticsView data={{ ...built, posts: [] }} postCount={built.posts.length} tab={tab} query={{ tab }} posts={built.posts} topPosts={built.posts} showSources={false} />);
  };

  afterEach(() => vi.useRealTimers());

  it("says which days the numbers cover, at the top and on every card", () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    show("overview");
    expect(screen.getByText(/Sep 16 – Oct 16/)).toBeInTheDocument();
    expect(screen.getByText("Published in the last 30 days")).toBeInTheDocument();
    for (const title of ["Engagement by week", "Posts per week", "Accounts", "Top posts"]) {
      expect(within(screen.getByText(title).closest("section")!).getByText("Last 30 days"), title).toBeInTheDocument();
    }
  });

  it("follower change follows the period, like the columns beside it", () => {
    show("overview", 7);
    // 1,000 now against 960 a week ago; the second account has only been counted for 3 days.
    const rows = screen.getAllByRole("row");
    const big = rows.find((r) => r.textContent?.includes("@sirakinb"))!;
    expect(within(big).getByText("+40")).toBeInTheDocument();
    const small = rows.find((r) => r.textContent?.includes("@buildwithaki"))!;
    expect(within(small).getByText("+3")).toBeInTheDocument();
    expect(within(small).getByText("since Oct 14")).toBeInTheDocument();
    expect(screen.getByText("+43 in the last 7 days")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "About Follower change column" }));
    expect(screen.getByRole("tooltip").textContent).toContain("last 7 days");
  });

  it("lists the biggest account first", () => {
    show("overview");
    const names = screen.getAllByRole("row").map((r) => r.textContent ?? "").filter((t) => t.includes("@"));
    expect(names[0]).toContain("@sirakinb");
  });

  it("every section title has an info button that explains it", () => {
    show("overview");
    for (const title of ["Engagement by week", "Posts per week", "Accounts", "Top posts", "Followers", "Posts"]) {
      expect(screen.getByRole("button", { name: `About ${title}` }), title).toBeInTheDocument();
    }
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "About Accounts" }));
    expect(screen.getByRole("tooltip").textContent).toMatch(/Followers is the latest count, today's unless it says otherwise.*cover the last 30 days/);
    fireEvent.keyDown(screen.getByRole("button", { name: "About Accounts" }), { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("tells same-named accounts apart by their handle, on every tab", () => {
    show("growth");
    expect(screen.getByText("@sirakinb")).toBeInTheDocument();
    expect(screen.getByText("@buildwithaki")).toBeInTheDocument();
    expect(screen.getByText(/in the last 30 days · \+40 in the last 7 days/)).toBeInTheDocument();
    expect(screen.getByText(/since Oct 14, when counting started/)).toBeInTheDocument();
  });

  it("names the account's handle on each post", () => {
    show("posts");
    expect(screen.getAllByText(/Aki \(@sirakinb\)/)).toHaveLength(3);
    expect(screen.getAllByText(/Aki \(@buildwithaki\)/)).toHaveLength(1);
  });

  it("reads a follower line day by day: the count and how it moved", () => {
    show("growth");
    const line = screen.getByRole("group", { name: /^Aki \(@sirakinb\): followers day by day/ });
    expect(screen.queryByRole("status")).toBeNull();
    fireEvent.focus(line);
    expect(screen.getByRole("status").textContent).toMatch(/Today.*1,000 followers.*\+10 from the day before/);
    fireEvent.keyDown(line, { key: "ArrowLeft" });
    fireEvent.keyDown(line, { key: "ArrowLeft" });
    expect(screen.getByRole("status").textContent).toMatch(/Fri, Oct 9.*960 followers.*\+60 since Sep 16/);
    fireEvent.blur(line);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows a week's numbers when a bar is pointed at", () => {
    show("overview");
    const chart = screen.getByRole("img", { name: "Posts per week by platform" });
    fireEvent.pointerEnter(within(chart).getByLabelText("Week of Oct 12: 4 posts"));
    const card = screen.getByRole("status");
    expect(card.textContent).toMatch(/Week of Oct 12 \(so far\)/);
    expect(card.textContent).toMatch(/Instagram4/);
  });

  it("only calls a slot the best when enough posts went out in it", () => {
    show("best-times");
    // One post at 40% (the small account) loses to three posts averaging 0.3% (the big one).
    expect(screen.getByText(/Your best slot so far is/).textContent).toMatch(/at 0\.3% engagement rate from 3 posts/);
    expect(screen.getByText(/Pick a platform at the top to see its own best times/)).toBeInTheDocument();
    const lucky = screen.getByRole("cell", { name: /: 40% from 1 post$/ });
    fireEvent.pointerEnter(lucky);
    expect(screen.getByText(/40% engagement rate from 1 post, too few to rely on yet/)).toBeInTheDocument();
  });

  it("says how often to post in plain words, from whole weeks only", () => {
    // Every post here went out in the week still running: there is no whole week to go by.
    show("best-times");
    expect(within(screen.getByText("How often to post").closest("section")!).getByText(/needs at least one whole week, Monday to Sunday/)).toBeInTheDocument();
    cleanup();

    // Three whole weeks: two with one post, one with three (one of them without numbers yet).
    const at = (days: number) => new Date(NOW - days * DAY).toISOString();
    const whole = buildDashboard({
      now: NOW, days: 30, refreshesUsed: 0, history: [], followers,
      accounts: [{ id: "a", platform: "instagram", display_name: "Aki", handle: "sirakinb", avatar_url: null }],
      posts: [
        row("w1", { connected_account_id: "a", likes: 30, published_at: at(22) }),
        row("w2", { connected_account_id: "a", likes: 50, published_at: at(15) }),
        row("w3a", { connected_account_id: "a", likes: 10, published_at: at(8) }),
        row("w3b", { connected_account_id: "a", likes: 10, published_at: at(7) }),
        row("w3c", { connected_account_id: "a", likes: undefined, comments: undefined, published_at: at(6) }),
        row("now", { connected_account_id: "a", likes: 900, published_at: at(1) }), // this week is still running: left out
      ],
    });
    const data: AnalyticsData = { ...whole, period: "last_30_days", platforms: [{ platform: "instagram", platform_name: "Instagram" }] };
    render(<AnalyticsView data={{ ...data, posts: [] }} postCount={data.posts.length} tab="best-times" query={{ tab: "best-times" }} posts={data.posts} topPosts={data.posts} showSources={false} />);
    const card = screen.getByText("How often to post").closest("section")!;
    expect(within(card).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Posts in a week", "Weeks like that", "Engagement rate"]);
    const line = (label: string) => within(card).getByText(label).closest("tr")!;
    expect(within(line("1 to 2 posts")).getByText("2")).toBeInTheDocument(); // two weeks like that
    expect(within(line("3 to 5 posts")).getByText("1")).toBeInTheDocument(); // the unrated post still makes it a 3-post week
    // Only a group with at least two weeks behind it is called the best.
    expect(within(line("1 to 2 posts")).getByText("Best so far")).toBeInTheDocument();
    expect(within(line("3 to 5 posts")).queryByText("Best so far")).toBeNull();
  });

  it("says when a weekly bar holds only part of a week", () => {
    show("overview", 7);
    const card = screen.getByText("Posts per week").closest("section")!;
    fireEvent.keyDown(within(card).getByRole("img"), { key: "Home" });
    expect(within(card).getByRole("status").textContent).toContain("(only partly in this period)");
    fireEvent.keyDown(within(card).getByRole("img"), { key: "End" });
    expect(within(card).getByRole("status").textContent).toContain("(so far)");
  });
});

// Progress: each headline number against the period just before.
describe("this period against the one before", () => {
  const accounts = [
    { id: "a", platform: "instagram" as const, display_name: "Aki", handle: "sirakinb", avatar_url: null },
    { id: "b", platform: "instagram" as const, display_name: "Post Social", handle: "postsocial.ai", avatar_url: null },
  ];
  const followers = [{ connected_account_id: "a", day: "2026-10-16", followers: 1000, source: "official" as const }];
  const posts = [row("n1", { connected_account_id: "a", likes: 56, views: 500, source: "official" }), row("b1", { connected_account_id: "b", likes: 9, views: 90, source: "official" })];
  const previousPosts = [row("o1", { connected_account_id: "a", likes: 50, views: 1000, published_at: new Date(NOW - 40 * DAY).toISOString(), source: "official" })];
  const show = (knownFrom: Array<{ connected_account_id: string; from: number | null }>) => {
    const built = buildDashboard({ now: NOW, days: 30, refreshesUsed: 0, history: [], accounts, followers, posts, previousPosts, knownFrom });
    const data: AnalyticsData = { ...built, period: "last_30_days", platforms: [{ platform: "instagram", platform_name: "Instagram" }] };
    return render(<AnalyticsView data={{ ...data, posts: [] }} postCount={data.posts.length} tab="overview" query={{}} posts={data.posts} topPosts={data.posts} showSources={false} />);
  };

  it("says how each headline number moved, and which accounts that leaves out", () => {
    show([{ connected_account_id: "a", from: NOW - 80 * DAY }, { connected_account_id: "b", from: NOW - 9 * DAY }]);
    expect(screen.getByText("+12% against the 30 days before")).toBeInTheDocument(); // engagements: 56 against 50
    expect(screen.getByText("−50% against the 30 days before")).toBeInTheDocument(); // views: 500 against 1,000
    expect(screen.getByText("Up from 5.0% in the 30 days before")).toBeInTheDocument(); // engagement rate: 5.6% against 5%
    expect(screen.getByText("Same as the 30 days before")).toBeInTheDocument(); // posts: 1 and 1
    expect(screen.getByText(/cover 1 of 2 accounts\. Left out, because their numbers don't go back far enough yet: Post Social \(@postsocial\.ai\)\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "About Engagements" }));
    expect(screen.getByRole("tooltip").textContent).toMatch(/it was 50, against 56 now for the same account\./);
  });

  it("doesn't call a drop over a short period a loss: the newest posts are still collecting", () => {
    const at = (days: number) => new Date(NOW - days * DAY).toISOString();
    const built = buildDashboard({
      now: NOW, days: 7, refreshesUsed: 0, history: [], accounts: [accounts[0]], followers,
      posts: [row("n1", { connected_account_id: "a", likes: 40, views: 1500, published_at: at(1), source: "official" })],
      previousPosts: [row("o1", { connected_account_id: "a", likes: 50, views: 1000, published_at: at(9), source: "official" }), row("o2", { connected_account_id: "a", likes: 0, views: 0, published_at: at(10), source: "official" })],
      knownFrom: [{ connected_account_id: "a", from: NOW - 80 * DAY }],
    });
    const data: AnalyticsData = { ...built, period: "last_7_days", platforms: [{ platform: "instagram", platform_name: "Instagram" }] };
    render(<AnalyticsView data={{ ...data, posts: [] }} postCount={data.posts.length} tab="overview" query={{}} posts={data.posts} topPosts={data.posts} showSources={false} />);
    // Engagements went from 50 to 40: said without the red, and with the reason.
    const drop = screen.getByText("−20% against the 7 days before. Newer posts are still collecting.");
    expect(drop.className).toContain("text-ps-muted");
    // A rise is a rise, and a change in how many posts went out is not about collecting.
    expect(screen.getByText("+50% against the 7 days before").className).toContain("text-ps-live-text");
    expect(screen.getByText("−50% against the 7 days before").className).toContain("text-ps-failed-text"); // posts: 1 against 2
  });

  it("says so when there is nothing to compare with yet", () => {
    show([{ connected_account_id: "a", from: NOW - 20 * DAY }, { connected_account_id: "b", from: null }]);
    expect(screen.queryByText(/against the 30 days before/)).toBeNull();
    expect(screen.getByText("No comparison with the 30 days before yet: no account's numbers go back that far.")).toBeInTheDocument();
  });
});

// A rate that covers several posts weighs each by the size of its account (PEN-101).
describe("accounts whose other posts aren't read", () => {
  const built = buildDashboard({
    now: NOW, days: 30, refreshesUsed: 0, history: [],
    accounts: [
      { id: "ig", platform: "instagram", display_name: "Maker IG", handle: "maker", avatar_url: null },
      { id: "li", platform: "linkedin", display_name: "Maker Profile", handle: null, avatar_url: null },
      { id: "x", platform: "x", display_name: "Maker X", handle: "makerx", avatar_url: null },
    ],
    followers: [
      { connected_account_id: "ig", day: "2026-10-16", followers: 1000, source: "official" },
      { connected_account_id: "li", day: "2026-10-16", followers: 500, source: "public" },
    ],
    posts: [
      row("ig1", { likes: 40 }),
      row("outside:1", { post_id: "", likes: 12, source: "official", outside: true }),
      row("li1", { platform: "linkedin", connected_account_id: "li", account: "Maker Profile", format: "text", likes: 3 }),
    ],
    insights: [{ connected_account_id: "ig", day: "2026-10-15", views: 2500, reach: 800, profile_views: 41, interactions: 120, engaged: null }],
    knownFrom: [
      { connected_account_id: "ig", from: NOW - 80 * DAY, read: true },
      { connected_account_id: "li", from: NOW - 80 * DAY, read: false },
      { connected_account_id: "x", from: NOW - 80 * DAY, read: false },
    ],
  });
  const partial: AnalyticsData = { ...built, period: "last_30_days", platforms: [{ platform: "instagram", platform_name: "Instagram" }, { platform: "linkedin", platform_name: "LinkedIn" }, { platform: "x", platform_name: "X" }] };
  const show = (tab: Tab, d = partial) => render(<AnalyticsView data={{ ...d, posts: [] }} postCount={d.posts.length} tab={tab} query={tab === "overview" ? {} : { tab }} posts={d.posts} topPosts={d.posts} showSources={false} />);

  it("says beside the count that it is only the posts made in Post Social", () => {
    show("overview");
    const table = within(screen.getByText("Accounts").closest("section")!).getByRole("table");
    const line = (name: string) => within(within(table).getByText(name).closest("tr")!).queryByText("made in Post Social");
    expect(line("Maker Profile")).toBeTruthy();
    expect(line("Maker X")).toBeTruthy();
    expect(line("Maker IG")).toBeNull();
    expect(screen.getByText(/LinkedIn and X count only the posts made in Post Social\. Other posts on those accounts aren't read\./)).toBeTruthy();
  });

  it("says so wherever the page claims to count every post", () => {
    show("overview");
    for (const title of ["Posts", "Posts per week"]) {
      fireEvent.click(screen.getByRole("button", { name: `About ${title}` }));
      expect(screen.getByRole("tooltip").textContent, title).toContain("On LinkedIn and X, only posts made in Post Social are counted.");
      fireEvent.keyDown(screen.getByRole("button", { name: `About ${title}` }), { key: "Escape" });
    }
  });

  it("says so on the list of posts too", () => {
    show("posts");
    fireEvent.click(screen.getByRole("button", { name: /^About Posts/ }));
    expect(screen.getByRole("tooltip").textContent).toContain("On LinkedIn and X, only posts made in Post Social are counted.");
  });

  it("names the platforms that have no account activity", () => {
    show("overview");
    const card = screen.getByText("Account activity").closest("section")!;
    expect(within(card).queryByText("Maker Profile")).toBeNull();
    expect(card.textContent).toContain("Not listed: LinkedIn and X. Post Social gets no whole-account numbers from them.");
  });

  it("says nothing of the kind when every account is read as a whole", () => {
    const whole: AnalyticsData = { ...partial, accounts: partial.accounts.filter((a) => a.id === "ig") };
    show("overview", whole);
    expect(screen.queryByText("made in Post Social")).toBeNull();
    expect(screen.queryByText(/count only the posts made in Post Social/)).toBeNull();
    expect(screen.getByText("Account activity").closest("section")!.textContent).not.toContain("Not listed");
    fireEvent.click(screen.getByRole("button", { name: "About Posts" }));
    expect(screen.getByRole("tooltip").textContent).not.toContain("only posts made in Post Social");
  });
});

describe("best times in the viewer's own time", () => {
  it("puts each post in the hour it went out locally, on either side of a clock change", () => {
    const before = process.env.TZ;
    process.env.TZ = "America/New_York";
    try {
      // 9:00 in New York on two Tuesdays: Oct 27 (13:00 UTC, daylight time) and Nov 3 (14:00 UTC, standard time).
      const at = (iso: string) => Math.floor(Date.parse(iso) / 1000);
      if (new Date("2026-11-03T14:00:00Z").getHours() !== 9) return; // this runtime can't change time zone: nothing to check
      const grid = localTimeGrid([[at("2026-10-27T13:00:00Z"), 10, 1000], [at("2026-11-03T14:00:00Z"), 30, 1000]]);
      // One slot, Tuesday 9 AM to 12 PM, with both posts: one UTC offset for both would split them.
      expect([...grid.entries()]).toEqual([["1:3", { posts: 2, rate: 0.02 }]]);
    } finally {
      if (before === undefined) delete process.env.TZ;
      else process.env.TZ = before;
    }
  });

  it("keeps a slot with too few posts pale, however high its rate, and lets the keyboard reach it", () => {
    const at = (days: number, hour: number) => { const d = new Date(NOW - days * DAY); d.setHours(hour, 0, 0, 0); return d.toISOString(); };
    const built = buildDashboard({
      now: NOW, days: 30, refreshesUsed: 0, history: [],
      accounts: [{ id: "ig", platform: "instagram", display_name: "Maker IG", handle: "maker", avatar_url: null }],
      followers: [{ connected_account_id: "ig", day: "2026-09-01", followers: 1000, source: "official" }],
      posts: [
        row("s1", { likes: 10, published_at: at(8, 10) }), row("s2", { likes: 10, published_at: at(15, 10) }), row("s3", { likes: 10, published_at: at(22, 10) }),
        row("lucky", { likes: 400, published_at: at(9, 19) }),
      ],
    });
    const d: AnalyticsData = { ...built, period: "last_30_days", platforms: [{ platform: "instagram", platform_name: "Instagram" }] };
    render(<AnalyticsView data={{ ...d, posts: [] }} postCount={d.posts.length} tab="best-times" query={{ tab: "best-times" }} posts={d.posts} topPosts={d.posts} showSources={false} />);
    const lucky = screen.getByRole("cell", { name: /: 40% from 1 post$/ });
    const steady = screen.getByRole("cell", { name: /: 1\.0% from 3 posts$/ });
    const alpha = (cell: HTMLElement) => Number(/\/ ([\d.]+)\)/.exec(cell.querySelector("span")!.getAttribute("style") ?? "")![1]);
    expect(alpha(lucky)).toBeLessThan(alpha(steady));
    expect(lucky.querySelector("span")!.className).toContain("text-ps-subtle");
    expect(screen.getByText(/Your best slot so far is/).textContent).toMatch(/at 1\.0% engagement rate from 3 posts/);
    // Tab reaches a box and reads it out, like pointing at it.
    expect(lucky).toHaveAttribute("tabindex", "0");
    fireEvent.focus(lucky);
    expect(screen.getByText(/40% engagement rate from 1 post, too few to rely on yet/)).toBeInTheDocument();
  });
});

describe("numbers that have stopped coming in", () => {
  const accounts = [
    { id: "ig", platform: "instagram" as const, display_name: "Maker IG", handle: "maker", avatar_url: null, health: "connected" },
    { id: "tt", platform: "tiktok" as const, display_name: "Maker TT", handle: "makertt", avatar_url: null, health: "needs_attention" },
    { id: "th", platform: "threads" as const, display_name: "Maker TH", handle: "makerth", avatar_url: null, health: "connected" },
  ];
  const built = buildDashboard({
    now: NOW, days: 30, refreshesUsed: 0, history: [], accounts,
    followers: [
      { connected_account_id: "ig", day: "2026-10-16", followers: 1000, source: "official" },
      { connected_account_id: "tt", day: "2026-10-06", followers: 400, source: "public" },
      { connected_account_id: "th", day: "2026-10-15", followers: 90, source: "official" },
    ],
    posts: [row("ig1", { likes: 40 })],
    previousPosts: [row("ig0", { likes: 30, published_at: new Date(NOW - 40 * DAY).toISOString() })],
    knownFrom: [
      { connected_account_id: "ig", from: NOW - 80 * DAY, read: true, last_read_at: new Date(NOW).toISOString(), stale: false },
      { connected_account_id: "tt", from: null, read: true, last_read_at: new Date(NOW - 9 * DAY).toISOString(), stale: true },
      { connected_account_id: "th", from: null, read: true, last_read_at: new Date(NOW - 5 * DAY).toISOString(), stale: true },
    ],
  });
  const stale: AnalyticsData = { ...built, period: "last_30_days", platforms: [{ platform: "instagram", platform_name: "Instagram" }, { platform: "tiktok", platform_name: "TikTok" }, { platform: "threads", platform_name: "Threads" }] };
  const show = () => render(<AnalyticsView data={{ ...stale, posts: [] }} postCount={stale.posts.length} tab="overview" query={{}} posts={stale.posts} topPosts={stale.posts} showSources={false} />);
  const rowOf = (name: string) => within(within(screen.getByText("Accounts").closest("section")!).getByRole("table")).getByText(name).closest("tr")!;

  it("says under the account's name that it needs reconnecting, or when it was last read", () => {
    show();
    expect(within(rowOf("Maker TT")).getByRole("link", { name: "Needs reconnecting: numbers have stopped" })).toHaveAttribute("href", "/beta/accounts");
    expect(within(rowOf("Maker TH")).getByText("Numbers last read Oct 11")).toBeTruthy();
    expect(within(rowOf("Maker IG")).queryByText(/Needs reconnecting|Numbers last read/)).toBeNull();
  });

  it("says which day an old follower count is from, and leaves a current one alone", () => {
    show();
    expect(within(rowOf("Maker TT")).getByText("as of Oct 6")).toBeTruthy();
    expect(within(rowOf("Maker IG")).queryByText(/^as of/)).toBeNull();
    expect(within(rowOf("Maker TH")).queryByText(/^as of/)).toBeNull(); // yesterday's count is current enough
  });

  it("gives the real reason an account is left out of the comparison", () => {
    show();
    expect(screen.getByText(/Left out, because their numbers have stopped coming in: Maker TT \(@makertt\), Maker TH \(@makerth\)\. Reconnecting the account on the Accounts page brings them back\./)).toBeTruthy();
    expect(screen.queryByText(/don't go back far enough yet/)).toBeNull();
  });
});

describe("a small account can't swing the engagement rate", () => {
  it("weighs every post by its account's followers, in the headline and in each time slot", () => {
    const at = new Date(NOW - 2 * DAY).toISOString();
    const built = buildDashboard({
      now: NOW, days: 30, refreshesUsed: 0, history: [],
      accounts: [
        { id: "big", platform: "instagram", display_name: "Big", handle: "big", avatar_url: null },
        { id: "tiny", platform: "tiktok", display_name: "Tiny", handle: "tiny", avatar_url: null },
      ],
      followers: [
        { connected_account_id: "big", day: "2026-10-16", followers: 5000, source: "official" },
        { connected_account_id: "tiny", day: "2026-10-16", followers: 12, source: "official" },
      ],
      posts: [
        ...[1, 2, 3, 4].map((n) => row(`b${n}`, { connected_account_id: "big", account: "Big", likes: 25, published_at: at, source: "official" as const })),
        row("t1", { platform: "tiktok", connected_account_id: "tiny", account: "Tiny", likes: 63, published_at: at, source: "official" }), // 525% on its own
      ],
    });
    // 163 engagements over 20,012 followers reached: 0.8%. A plain average of the five posts' rates would say 105%.
    expect(built.summary.engagement_rate).toBe(0.0081);
    const data: AnalyticsData = { ...built, period: "last_30_days", platforms: [{ platform: "instagram", platform_name: "Instagram" }, { platform: "tiktok", platform_name: "TikTok" }] };
    render(<AnalyticsView data={{ ...data, posts: [] }} postCount={5} tab="best-times" query={{ tab: "best-times" }} posts={[]} topPosts={[]} showSources={false} />);
    expect(screen.getByText(/Your best slot so far is/).textContent).toMatch(/at 0\.8% engagement rate from 5 posts/);
  });
});

// Wording that has to match the numbers beside it (PEN-112).
describe("what each number covers", () => {
  const DAYS = 30;
  const insight = (id: string, day: string) => ({ connected_account_id: id, day, views: 10, reach: 5, profile_views: 1, interactions: 2, engaged: null });
  const everyDay = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, i) => new Date(NOW - (from - i) * DAY).toISOString().slice(0, 10));
  const built = buildDashboard({
    now: NOW, days: DAYS, refreshesUsed: 0, history: [],
    accounts: [
      { id: "ig", platform: "instagram", display_name: "Whole", handle: "whole", avatar_url: null },
      { id: "new", platform: "instagram", display_name: "Newer", handle: "newer", avatar_url: null },
      { id: "yt", platform: "youtube", display_name: "Channel", handle: "channel", avatar_url: null },
      { id: "th", platform: "threads", display_name: "Just connected", handle: "fresh", avatar_url: null },
      { id: "tt", platform: "tiktok", display_name: "Clips", handle: "clips", avatar_url: null },
    ],
    followers: [
      { connected_account_id: "ig", day: "2026-10-16", followers: 1000, source: "official" },
      { connected_account_id: "yt", day: "2026-10-12", followers: 40, source: "official" },
    ],
    posts: [
      row("rated", { likes: 40, reach: 90, source: "official" }),
      row("unrated", { platform: "tiktok", connected_account_id: "tt", account: "Clips", likes: 3, reach: 10, source: "official" }),
    ],
    insights: [...everyDay(30, 1).map((d) => insight("ig", d)), ...everyDay(5, 1).map((d) => insight("new", d)), ...everyDay(30, 3).map((d) => insight("yt", d))],
    audiences: [
      { connected_account_id: "ig", breakdowns: { country: [{ label: "US", value: 3 }] }, fetched_at: "2026-10-15T00:00:00Z" },
      { connected_account_id: "yt", breakdowns: { country: [{ label: "US", value: 3 }] }, fetched_at: "2026-10-15T00:00:00Z" },
    ],
  });
  const data: AnalyticsData = { ...built, build_up: [{ day: 1, share: 0.5, posts: 12 }, { day: 30, share: 1, posts: 12 }], period: "last_30_days", platforms: [{ platform: "instagram", platform_name: "Instagram" }, { platform: "bluesky", platform_name: "Bluesky" }] };
  const show = (tab: Tab, d = data, query: Record<string, string> = {}) => render(<AnalyticsView data={{ ...d, posts: [] }} postCount={d.posts.length} tab={tab} query={query} posts={d.posts} topPosts={d.posts} showSources={false} />);

  it("the headline rate, followers and reach each say what they are from", () => {
    show("overview");
    expect(screen.getByText("From 1 of 2 posts in the last 30 days")).toBeInTheDocument();
    expect(screen.getByText("Covers 2 of 5 accounts")).toBeInTheDocument();
    const reach = screen.getByText("Reach").closest("section")!;
    expect(within(reach).getByText("On posts from the last 30 days")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "About Followers" }));
    expect(screen.getByRole("tooltip").textContent).toContain("there is no count for them: Instagram (@newer), Threads (@fresh) and TikTok (@clips).");
  });

  it("account activity says which days are missing, and tells waiting apart from never", () => {
    show("overview");
    const card = screen.getByText("Account activity").closest("section")!;
    const line = (name: string) => within(card).getByText(name).closest("tr")!.textContent;
    expect(line("Whole")).not.toMatch(/ounted/);
    expect(line("Newer")).toContain("Counted since Oct 11");
    expect(line("Channel")).toContain("Counted up to Oct 13");
    expect(card.textContent).toContain("Not listed: TikTok. Post Social gets no whole-account numbers from it.");
    expect(card.textContent).toContain("Nothing received yet for Threads (@fresh).");
    fireEvent.click(within(card).getByRole("button", { name: "About Interactions column" }));
    expect(screen.getByRole("tooltip").textContent).toContain("on posts of any age");
  });

  it("the audience and the build-up say what they are from, and an old single count says its day", () => {
    show("growth");
    expect(screen.getByText("Followers, as of now")).toBeInTheDocument();
    expect(screen.getByText("Viewers, last 90 days")).toBeInTheDocument();
    expect(screen.getByText(/Day 1 is the day it went out\. From 12 posts made in Post Social/)).toBeInTheDocument();
    expect(screen.getByText("Counted once, on Oct 12")).toBeInTheDocument();
    expect(screen.getByText("Counting started today")).toBeInTheDocument();
  });

  it("a platform with nothing connected says so, on every tab, with a way back", () => {
    const none: AnalyticsData = { ...buildDashboard({ now: NOW, days: DAYS, refreshesUsed: 0, history: [], accounts: [], followers: [], posts: [] }), period: "last_30_days", platforms: data.platforms };
    for (const tab of ["overview", "posts", "growth", "best-times"] as const) {
      show(tab, none, { tab, platform: "bluesky" });
      expect(screen.getByText(/No Bluesky account connected\./), tab).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Show all platforms" })).toHaveAttribute("href", `/beta/analytics?tab=${tab}`);
      cleanup();
    }
    show("growth", none);
    expect(screen.getByText(/No accounts with stats yet/)).toBeInTheDocument();
  });
});
