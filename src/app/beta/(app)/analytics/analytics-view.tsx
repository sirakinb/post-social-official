"use client";

// The Analytics page's four tabs. Only numbers a platform reports are shown: a post lists
// just its own results, accounts compare on what every platform gives (followers, posts,
// engagements), and empty spots are left blank rather than filled with dashes.
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { PlatformCardIcon } from "@/components/platform-logos";
import { Card, CardHeader } from "@/components/beta/ui";
import { cn } from "@/lib/utils";
import { InfoTip } from "@/components/beta/info-tip";
import { LinkPending } from "@/components/beta/link-pending";
import { CADENCE_LABELS, FORMAT_LABELS, PLATFORM_COLORS, POST_SORTS, TABS, count, listOf, localSlot, percent, resultsOf, signed, versus, viewLength, watchTime, type Tab } from "@/lib/beta/analytics-view";
import { ChartTip, FollowerLine, WeekBars, useScrub, type WeekBar } from "./charts";
import type { Dashboard } from "../../../../../backend/lib/analytics-dashboard";
import type { Platform } from "../../../../../backend/lib/connections/platforms";

export type AnalyticsData = Dashboard & { period: string; platforms: Array<{ platform: Platform; platform_name: string }> };
export type { Tab };
type Post = Dashboard["posts"][number];
type Account = Dashboard["accounts"][number];

const SOURCE_LABELS = { official: "Official", public: "Public", mixed: "Official + public" } as const;
// Who reported a post's numbers, when it's the platform's own API.
const PLATFORM_SOURCES: Record<Platform, string> = { instagram: "Instagram", facebook: "Facebook", threads: "Threads", youtube: "YouTube", tiktok: "TikTok", linkedin: "LinkedIn", bluesky: "Bluesky", x: "X" };
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const noSubscribe = () => () => {};
// False while the page renders on the server, true in the browser: times can then be shown in
// the viewer's own time zone without the two renders disagreeing.
const useInBrowser = () => useSyncExternalStore(noSubscribe, () => true, () => false);
const localDay = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric" });
// The days a period covers, in the viewer's own time zone once in the browser (the server
// only knows UTC, where late evening in the US is already tomorrow).
function useRange(days: number, start: string, end: string) {
  return useSyncExternalStore(noSubscribe, () => `${localDay(Date.now() - days * 86_400_000)} – ${localDay(Date.now())}`, () => `${day(start)} – ${day(end)}`);
}
// The days of the period just before, the same way.
function useEarlierRange(days: number, start: string | undefined, end: string | undefined) {
  return useSyncExternalStore(noSubscribe, () => `${localDay(Date.now() - 2 * days * 86_400_000)} – ${localDay(Date.now() - days * 86_400_000)}`, () => (start && end ? `${day(start)} – ${day(end)}` : ""));
}
const localTime = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
// What an engagement rate is, said the same way wherever it's explained.
const RATE = "A post's engagement rate is its likes, comments, shares, reposts, quotes and saves divided by the followers its account had when it went out. For several posts together it is their engagements added up, divided by the followers they went out to, so a post on a big account counts for more than one on a small account.";
// The platforms whose accounts count only the posts made in Post Social: their other posts
// aren't read (LinkedIn shares no list of a profile's posts with apps; X is read only for
// workspaces with a card).
const madeHereOnly = (accounts: Account[]) => [...new Set(accounts.filter((a) => a.only_made_here).map((a) => a.platform_name))];
// A sentence for the info text of anything that says it counts every post.
const madeHereNote = (accounts: Account[]) => {
  const platforms = madeHereOnly(accounts);
  return platforms.length ? ` On ${listOf(platforms)}, only posts made in Post Social are counted.` : "";
};
const posted = (n: number) => `${count(n)} post${n === 1 ? "" : "s"}`;
const handleOf = (handle: string | null) => (handle ? `@${handle.replace(/^@/, "")}` : null);

// The period a card's numbers cover, on the right of its header: still in view after scrolling
// away from the switch at the top of the page.
function Period({ days }: { days: number }) {
  return <span className="flex-none text-[11px] text-ps-subtle">Last {days} days</span>;
}

// A table's column title with its explanation behind the same "i" as everything else on the
// page, so a phone can open it too (a title attribute only answers to a mouse).
function Column({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <th scope="col" aria-label={label} className="px-3 py-2 text-right font-medium">
      <span className="inline-flex items-center gap-1 whitespace-nowrap">
        {label}
        <InfoTip label={`${label} column`} align="right">{children}</InfoTip>
      </span>
    </th>
  );
}

// Accounts in a sentence, the first few of them, by platform and handle: people often use the
// same name and handle everywhere.
const accountNames = (list: Account[]) =>
  listOf([...list.slice(0, 3).map((a) => `${a.platform_name} (${handleOf(a.handle) ?? a.name})`), ...(list.length > 3 ? [`${list.length - 3} more`] : [])]);

// An account as it's named everywhere on the page: logo, name and handle, so two accounts
// with the same name can be told apart.
function AccountLabel({ account: a, note }: { account: Account; note?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <PlatformCardIcon platform={a.platform} size="sm" />
      <span className="min-w-0">
        <span className="block truncate text-ps-text">{a.name}</span>
        {a.handle && <span className="block truncate text-[11px] text-ps-subtle">{handleOf(a.handle)}</span>}
        {note}
      </span>
    </div>
  );
}

export function AnalyticsView(props: {
  data: AnalyticsData; // without its posts list; those come trimmed below
  postCount: number;
  tab: Tab;
  query: Record<string, string>; // the page's current link settings (period, platform, sort, workspace)
  posts: Post[]; // the Posts tab's list, already sorted and trimmed
  topPosts: Post[];
  showSources: boolean;
  // The workspace, when the person may change things: a YouTube post then offers "Edit on YouTube".
  manageIn?: string | null;
}) {
  const { tab, query, showSources } = props;
  // Biggest accounts first, in every list of accounts.
  const data = { ...props.data, accounts: [...props.data.accounts].sort((a, b) => (b.followers ?? -1) - (a.followers ?? -1)) };
  const handles = new Map(data.accounts.map((a) => [a.id, handleOf(a.handle)]));
  const inBrowser = useInBrowser();
  const range = useRange(data.days, data.period_start, data.period_end);
  const manageIn = props.manageIn ?? null;
  const picked = data.platforms.find((p) => p.platform === query.platform);
  const href = (next: Record<string, string | null>) => {
    const q = new URLSearchParams(query);
    for (const [key, value] of Object.entries(next)) {
      if (value === null) q.delete(key);
      else q.set(key, value);
    }
    return `/beta/analytics?${q}`;
  };

  return (
    <>
      <nav aria-label="Analytics sections" className="mt-5 flex gap-5 border-b border-ps-line text-[13px]">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={href({ tab: t.id === "overview" ? null : t.id })}
            aria-current={t.id === tab ? "page" : undefined}
            className={cn("relative -mb-px border-b-2 pb-2.5", t.id === tab ? "border-ps-plum font-medium text-ps-text" : "border-transparent text-ps-muted hover:text-ps-text")}
          >
            {t.label}
            <LinkPending />
          </Link>
        ))}
      </nav>

      <div className="mt-3 flex flex-wrap items-center gap-1.5" aria-label="Platforms">
        <FilterChip href={href({ platform: null })} active={!query.platform}>All platforms</FilterChip>
        {data.platforms.map((p) => (
          <FilterChip key={p.platform} href={href({ platform: p.platform })} active={query.platform === p.platform}>
            <PlatformCardIcon platform={p.platform} size="sm" className="h-4 w-4" />
            {p.platform_name}
          </FilterChip>
        ))}
      </div>

      <p className="mt-3 text-[11px] text-ps-subtle">
        <span className="font-medium text-ps-muted">Last {data.days} days</span> · {range} ·{" "}
        {tab === "growth" ? "Follower counts, saved once a day." : "Posts published in these days, with the numbers they have now."}
      </p>

      <div className="mt-4 flex flex-col gap-4">
        {/* No accounts and no posts: every tab says why, and what to do about it. */}
        {data.accounts.length === 0 && props.postCount === 0 ? (
          <Card>
            <Empty>
              {picked ? (
                <>No {picked.platform_name} account connected. <Link href={href({ platform: null })} className="text-ps-plum-soft hover:text-ps-text">Show all platforms</Link> or <Link href="/beta/accounts" className="text-ps-plum-soft hover:text-ps-text">connect one</Link>.</>
              ) : (
                <>No accounts with stats yet. <Link href="/beta/accounts" className="text-ps-plum-soft hover:text-ps-text">Connect an account</Link> and post: numbers appear a few minutes after a post goes live.</>
              )}
            </Empty>
          </Card>
        ) : (
          <>
            {tab === "overview" && <Overview data={data} topPosts={props.topPosts} showSources={showSources} manageIn={manageIn} handles={handles} />}
            {tab === "posts" && <PostsTab total={props.postCount} posts={props.posts} sort={query.sort ?? "newest"} href={href} showSources={showSources} manageIn={manageIn} handles={handles} days={data.days} except={madeHereNote(data.accounts)} />}
            {tab === "growth" && <Growth data={data} />}
            {tab === "best-times" && <BestTimes data={data} onePlatform={Boolean(query.platform) || data.platforms.length < 2} />}
          </>
        )}
      </div>

      {/* The person's own time, so only the browser writes it. Not even a UTC time is safe to draw
          on the server: Safari writes "Dec 25 at 11:52 PM" where the server writes "Dec 25, 11:52 PM". */}
      {data.updated_at && (
        <p className="mt-4 text-[11px] text-ps-subtle">
          Numbers last read{inBrowser && ` ${localTime(data.updated_at)}, your time.`}
        </p>
      )}
    </>
  );
}

function FilterChip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={cn("relative inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs", active ? "border-ps-line-strong bg-ps-segment text-ps-text" : "border-ps-line text-ps-muted hover:text-ps-text")}>
      {children}
      <LinkPending className="inset-x-3" />
    </Link>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-4 py-8 text-center text-ps-muted">{children}</p>;
}

// ---------- Overview ----------

type Handles = Map<string, string | null>;

function Overview({ data, topPosts, showSources, manageIn, handles }: { data: AnalyticsData; topPosts: Post[]; showSources: boolean; manageIn: string | null; handles: Handles }) {
  const s = data.summary;
  const span = `the last ${data.days} days`;
  // Followers: the change runs over the period, or from the first count when every account
  // started being counted inside it.
  const counted = data.accounts.filter((a) => a.followers !== null);
  const tracked = counted.some((a) => a.change_in_period !== null || a.change_since_start !== null);
  // Accounts with no count are left out of the total, so the tile says how many it covers.
  const uncounted = data.accounts.filter((a) => a.followers === null);
  const allNew = counted.length > 0 && counted.every((a) => a.change_in_period === null);
  const followerNote = !tracked || s.follower_change === null
    ? `Today, across ${counted.length === 1 ? "1 account" : `${counted.length} accounts`}`
    : `${signed(s.follower_change)} ${allNew && s.follower_change_since ? `since ${day(s.follower_change_since)}` : `in ${span}`}`;

  // Against the period just before, over the accounts with numbers for both (data.comparison).
  const c = data.comparison;
  const before = `the ${data.days} days before`;
  const earlierRange = useEarlierRange(data.days, c?.period_start, c?.period_end);
  type Total = keyof NonNullable<typeof c>["current"];
  // Over a short period the newest posts are still collecting engagement while the earlier
  // period's have finished, so a drop in anything but the number of posts may be only that:
  // it is said in plain colour, with the reason, instead of as a loss.
  const moved = (key: Total) => {
    const m = c ? versus(c.current[key], c.previous[key], data.days, key === "engagement_rate") : null;
    if (!m || !c?.still_collecting || key === "posts" || m.tone !== "down") return m;
    return { text: `${m.text}. Newer posts are still collecting.`, tone: "same" as const };
  };
  // What the comparison is made of, for a number's info: the earlier figure, and this period's
  // for the same accounts when some accounts are left out of it.
  const basis = (key: Total) => {
    if (!c || c.previous[key] === null || c.current[key] === null) return "";
    const show = key === "engagement_rate" ? percent : count;
    const partial = c.left_out.length > 0;
    return ` In ${before} (${earlierRange}) it was ${show(c.previous[key]!)}${partial ? `, against ${show(c.current[key]!)} now for the same ${c.accounts === 1 ? "account" : `${c.accounts} accounts`}` : ""}.`;
  };
  const stillCounting = c ? " The newest posts are still collecting engagement, so a short period can read a little low." : "";

  const tiles: Array<{ label: string; value: string; note: string; covers?: string; info: string; moved?: ReturnType<typeof moved> }> = [];
  if (s.engagement_rate !== null) tiles.push({ label: "Engagement rate", value: percent(s.engagement_rate), note: `From ${s.rated_posts < s.posts ? `${count(s.rated_posts)} of ${posted(s.posts)}` : posted(s.posts)} in ${span}`, info: `${RATE} This covers the posts published in ${span}.${s.rated_posts < s.posts ? " Posts with no numbers yet, or on an account with no follower count, have no rate and are left out." : ""}${basis("engagement_rate")}${stillCounting}`, moved: moved("engagement_rate") });
  tiles.push({ label: "Engagements", value: count(s.engagements), note: `On posts from ${span}`, info: `Likes, comments, shares, reposts, quotes and saves on posts published in ${span}, counted up to now.${basis("engagements")}${stillCounting}`, moved: moved("engagements") });
  if (s.followers !== null) tiles.push({ label: "Followers", value: count(s.followers), note: followerNote, covers: uncounted.length ? `Covers ${counted.length} of ${data.accounts.length} accounts` : undefined, info: `Followers on your connected accounts today, added up.${uncounted.length ? ` Left out, because there is no count for ${uncounted.length === 1 ? "it" : "them"}: ${accountNames(uncounted)}.` : ""} The change is how many were gained or lost in ${span}. An account connected during that time counts from its first day.` });
  tiles.push({ label: "Posts", value: count(s.posts), note: `Published in ${span}`, info: `Every post on your connected accounts in this time, including posts made outside Post Social.${madeHereNote(data.accounts)}${basis("posts")}`, moved: moved("posts") });
  if (s.views !== null) tiles.push({ label: "Views", value: count(s.views), note: `On posts from ${span}`, info: `Views of posts published in ${span}, on the platforms that report views.${basis("views")}${stillCounting}`, moved: moved("views") });
  if (s.reach !== null) tiles.push({ label: "Reach", value: count(s.reach), note: `On posts from ${span}`, info: `How many people saw each post published in ${span}, added up across posts. Someone who saw two posts is counted twice.${basis("reach")}`, moved: moved("reach") });

  // Which accounts a comparison leaves out, or why there is none.
  // Two different reasons, and only one of them is fixed by waiting.
  const named = (reason: "too_new" | "not_read") => {
    const list = c ? c.left_out.filter((a) => a.reason === reason).map((a) => `${a.name}${a.handle ? ` (${handleOf(a.handle)})` : ""}`) : [];
    return list.length ? `${list.slice(0, 3).join(", ")}${list.length > 3 ? ` and ${list.length - 3} more` : ""}` : "";
  };
  const names = c ? c.left_out : [];
  const comparisonNote = c
    ? names.length
      ? `Comparisons with ${before} cover ${c.accounts} of ${c.accounts + names.length} accounts.${named("too_new") ? ` Left out, because their numbers don't go back far enough yet: ${named("too_new")}.` : ""}${named("not_read") ? ` Left out, because their numbers have stopped coming in: ${named("not_read")}. Reconnecting the account on the Accounts page brings them back.` : ""}`
      : null
    : data.accounts.length
      ? `No comparison with ${before} yet: no account's numbers go back that far.`
      : null;

  return (
    <>
      <div className={cn("grid gap-3 sm:grid-cols-2", tiles.length > 5 ? "lg:grid-cols-6" : "lg:grid-cols-5")}>
        {tiles.map((t, i) => (
          <Card key={t.label} className="p-4">
            <div className="flex items-center gap-1.5">
              <p className="text-xs text-ps-muted">{t.label}</p>
              <InfoTip label={t.label} align={i >= tiles.length / 2 ? "right" : "left"}>{t.info}</InfoTip>
            </div>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-ps-text">{t.value}</p>
            {t.moved && <p className={cn("mt-1 text-[11px]", t.moved.tone === "up" ? "text-ps-live-text" : t.moved.tone === "down" ? "text-ps-failed-text" : "text-ps-muted")}>{t.moved.text}</p>}
            <p className="mt-1 text-[11px] text-ps-subtle">{t.note}</p>
            {t.covers && <p className="mt-0.5 text-[11px] text-ps-subtle">{t.covers}</p>}
          </Card>
        ))}
      </div>
      {comparisonNote && <p className="-mt-1 text-[11px] text-ps-subtle">{comparisonNote}</p>}

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader title="Engagement by week" info="Each bar is a week. It adds up the engagement on posts published that week, however long that engagement took to arrive. Point at a bar for its numbers. The newest bar is the week still running, so it is usually shorter." action={<Period days={data.days} />} />
          <EngagementChart weekly={data.weekly} hasViews={s.views !== null} />
        </Card>
        <Card>
          <CardHeader title="Posts per week" info={`How many posts went out each week, coloured by platform. Posts made outside Post Social are counted too.${madeHereNote(data.accounts)} Point at a bar for the split.`} action={<Period days={data.days} />} />
          <PostsPerWeek data={data} />
        </Card>
      </div>

      <Card>
        <CardHeader title="Accounts" info={`Followers is the latest count, today's unless it says otherwise. Follower change, posts, engagements and engagement rate cover ${span}. ${RATE}`} action={<Period days={data.days} />} />
        {data.accounts.length ? <AccountTable accounts={data.accounts} showSources={showSources} days={data.days} today={data.period_end} /> : <Empty>No accounts connected for these platforms.</Empty>}
      </Card>

      {data.accounts.some((a) => a.insights) && (
        <Card>
          <CardHeader title="Account activity" info={`What each platform counted for the whole account in ${span}: everything that happened on it in those days, on posts of any age, including posts made outside Post Social. Reach is people per day on average, because the same person can be reached on several days.`} action={<Period days={data.days} />} />
          <AccountActivity accounts={data.accounts.filter((a) => a.insights)} days={data.days} start={data.period_start} end={data.period_end} missing={data.accounts.filter((a) => !a.insights)} />
        </Card>
      )}

      {topPosts.length > 0 && (
        <Card>
          <CardHeader title="Top posts" info={`The posts published in ${span} with the most engagements. The Posts tab lists them all.`} action={<Period days={data.days} />} />
          <ul className="divide-y divide-ps-fg/[0.06]">
            {topPosts.map((p) => <PostRow key={p.destination_id} post={p} showSources={showSources} manageIn={manageIn} handle={handles.get(p.account_id)} />)}
          </ul>
        </Card>
      )}
    </>
  );
}

const PARTS = [
  { key: "likes", label: "Likes", color: "#E4579B" },
  { key: "comments", label: "Comments", color: "#4C8DF6" },
  { key: "shares", label: "Reposts & shares", color: "#2FC6B8" },
  { key: "saves", label: "Saves", color: "#9B7BF0" },
] as const;

type Week = AnalyticsData["weekly"][number];
type Measure = "engagements" | "views" | "rate";

// One measure at a time, as weekly bars on its own scale: likes are usually many times
// comments and shares, so on shared lines the smaller ones would flatten out. Engagement
// bars are split by type, so the total and its mix show together.
export function EngagementChart({ weekly, hasViews }: { weekly: AnalyticsData["weekly"]; hasViews: boolean }) {
  const hasRate = weekly.some((w) => w.engagement_rate !== null);
  const measures: Array<{ id: Measure; label: string }> = [
    { id: "engagements", label: "Engagements" },
    ...(hasViews ? [{ id: "views" as const, label: "Views" }] : []),
    ...(hasRate ? [{ id: "rate" as const, label: "Engagement rate" }] : []),
  ];
  const [measure, setMeasure] = useState<Measure>("engagements");
  const parts = PARTS.filter((p) => p.key !== "saves" || weekly.some((w) => w.saves > 0));
  const total = (w: Week) => (measure === "views" ? w.views : measure === "rate" ? (w.engagement_rate ?? 0) : parts.reduce((t, p) => t + w[p.key], 0));
  const max = Math.max(...weekly.map(total));
  const show = (n: number) => (measure === "rate" ? percent(n) : count(n));
  const label = (w: Week) =>
    `Week of ${day(w.week_start)}: ` +
    (measure === "engagements"
      ? parts.map((p) => `${count(w[p.key])} ${p.label.toLowerCase()}`).join(", ")
      : measure === "views"
        ? `${count(w.views)} views`
        : w.engagement_rate === null ? "no rated posts" : `${percent(w.engagement_rate)} engagement rate`);
  const postsIn = (w: Week) => Object.values(w.posts_by_platform).reduce((a, b) => a + b, 0);
  const bars: WeekBar[] = weekly.map((w) => ({
    week_start: w.week_start,
    cut: w.cut,
    aria: label(w),
    top: show(total(w)),
    ...(measure === "engagements"
      ? { parts: parts.map((p) => ({ label: p.label, value: w[p.key], color: p.color })), total: { label: "Engagements", value: count(total(w)) } }
      : measure === "views"
        ? { parts: [{ label: "Views", value: w.views, color: "#C9A227" }] }
        : {
            parts: [{ label: "Engagement rate", value: w.engagement_rate ?? 0, color: "#2FC6B8" }],
            rows: [{ label: "Engagement rate", value: w.engagement_rate === null ? "No rated posts" : percent(w.engagement_rate), color: "#2FC6B8" }, { label: "Posts", value: count(postsIn(w)) }],
          }),
  }));
  return (
    <div className="px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-lg border border-ps-line p-0.5 text-[11px]" role="group" aria-label="Measure">
          {measures.map((m) => (
            <button key={m.id} type="button" aria-pressed={measure === m.id} onClick={() => setMeasure(m.id)} className={cn("rounded-md px-2 py-0.5", measure === m.id ? "bg-ps-segment text-ps-text" : "text-ps-muted hover:text-ps-text")}>
              {m.label}
            </button>
          ))}
        </div>
        {max > 0 && <span className="text-[11px] tabular-nums text-ps-subtle">Highest week {show(max)}</span>}
      </div>
      {max > 0 ? (
        <div className="mt-3">
          <WeekBars name={`${measures.find((m) => m.id === measure)!.label} by week`} bars={bars} max={max} />
        </div>
      ) : (
        <Empty>No engagement in this period yet.</Empty>
      )}
      {measure === "engagements" && max > 0 && (
        <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ps-muted">
          {parts.map((p) => (
            <li key={p.key} className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
              {p.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PostsPerWeek({ data }: { data: AnalyticsData }) {
  const sum = (w: Week) => Object.values(w.posts_by_platform).reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...data.weekly.map(sum));
  if (!data.posts_by_platform.length) return <Empty>No posts in this period yet.</Empty>;
  const bars: WeekBar[] = data.weekly.map((w) => ({
    week_start: w.week_start,
    cut: w.cut,
    aria: `Week of ${day(w.week_start)}: ${sum(w)} post${sum(w) === 1 ? "" : "s"}`,
    top: count(sum(w)),
    parts: data.posts_by_platform.map((p) => ({ label: p.platform_name, value: w.posts_by_platform[p.platform] ?? 0, color: PLATFORM_COLORS[p.platform] })),
    rows: data.posts_by_platform.filter((p) => w.posts_by_platform[p.platform]).map((p) => ({ label: p.platform_name, value: count(w.posts_by_platform[p.platform]), color: PLATFORM_COLORS[p.platform] })),
    total: { label: "Posts", value: count(sum(w)) },
  }));
  return (
    <div className="px-4 py-3">
      <WeekBars name="Posts per week by platform" bars={bars} max={max} />
      <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ps-muted">
        {data.posts_by_platform.map((p) => (
          <li key={p.platform} className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: PLATFORM_COLORS[p.platform] }} />
            {p.platform_name} · {count(p.posts)} post{p.posts === 1 ? "" : "s"}
          </li>
        ))}
      </ul>
    </div>
  );
}

// Why an account's numbers may be out of date, said under its name: its login stopped working,
// or the platform hasn't answered for it in days.
function AccountState({ account: a }: { account: Account }) {
  if (a.needs_reconnecting) return <Link href="/beta/accounts" className="block text-[11px] text-ps-failed-text hover:underline">Needs reconnecting: numbers have stopped</Link>;
  if (a.read_stale && a.last_read_at) return <span className="block text-[11px] text-ps-failed-text">Numbers last read {day(a.last_read_at)}</span>;
  return null;
}

export function AccountTable({ accounts, showSources, days = 30, today }: { accounts: Account[]; showSources: boolean; days?: number; today?: string }) {
  const partial = madeHereOnly(accounts);
  // A follower count more than two days old is not "today's": it says which day it is from.
  const old = (asOf: string | null) => Boolean(today && asOf && Date.parse(today) - Date.parse(asOf) > 2 * 86_400_000);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[740px] text-[13px]">
        <thead>
          <tr className="text-left text-xs text-ps-subtle">
            <th className="px-4 py-2 font-medium">Account</th>
            <Column label="Followers">The latest count: today&apos;s, unless a date is shown under it.</Column>
            <Column label="Follower change">Followers gained or lost in the last {days} days, or since counting started when that is more recent.</Column>
            <Column label="Posts">Posts published in the last {days} days.</Column>
            <Column label="Engagements">Likes, comments, shares, reposts, quotes and saves on those posts, counted up to now.</Column>
            <Column label="Engagement rate">Those engagements divided by the followers the posts went out to.</Column>
            {showSources && <th className="px-3 py-2 text-right font-medium">Data</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-ps-fg/[0.06]">
          {accounts.map((a) => {
            const change = a.change_in_period ?? a.change_since_start;
            return (
              <tr key={a.id}>
                <td className="px-4 py-2.5"><AccountLabel account={a} note={<AccountState account={a} />} /></td>
                <td className="px-3 py-2.5 text-right tabular-nums text-ps-text">
                  {a.followers !== null ? (
                    <>
                      {count(a.followers)}
                      {old(a.followers_as_of) && <span className="block text-[11px] text-ps-subtle">as of {day(a.followers_as_of!)}</span>}
                    </>
                  ) : a.followers_note === "needs_card" ? (
                    <Link href="/beta/billing" className="text-[11px] text-ps-plum-soft hover:text-ps-text">Add a card to see</Link>
                  ) : (
                    <span className="text-[11px] text-ps-subtle">{a.platform === "youtube" && !a.handle ? "After your first video" : "Counting"}</span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {change !== null ? <span className={change > 0 ? "text-ps-live-text" : change < 0 ? "text-ps-failed-text" : "text-ps-muted"}>{signed(change)}</span> : a.tracking_since ? <span className="text-[11px] text-ps-subtle">Counting since {day(a.tracking_since)}</span> : null}
                  {change !== null && a.change_in_period === null && a.tracking_since && <span className="block text-[11px] text-ps-subtle">since {day(a.tracking_since)}</span>}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-ps-text">
                  {a.posts}
                  {a.only_made_here && <span className="block text-[11px] text-ps-subtle">made in Post Social</span>}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-ps-text">{count(a.engagements)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums text-ps-text">
                  {a.engagement_rate !== null ? percent(a.engagement_rate) : ""}
                  {a.engagement_rate !== null && a.rated_posts < a.posts && <span className="block text-[11px] text-ps-subtle">from {count(a.rated_posts)} of {posted(a.posts)}</span>}
                </td>
                {showSources && <td className="px-3 py-2.5 text-right text-[11px] text-ps-muted">{a.source ? SOURCE_LABELS[a.source as keyof typeof SOURCE_LABELS] : ""}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      {partial.length > 0 && (
        <p className="px-4 pb-3 pt-1 text-[11px] text-ps-subtle">
          {listOf(partial)} {partial.length === 1 ? "counts" : "count"} only the posts made in Post Social. Other posts on {accounts.filter((a) => a.only_made_here).length === 1 ? "that account" : "those accounts"} aren&apos;t read.
        </p>
      )}
    </div>
  );
}

// What each account did as a whole over the period, from the platform's own account numbers:
// views and interactions added up, reach as a daily average, profile visits, and for YouTube
// how long its videos were watched and the subscribers it gained.
// Only Instagram, Facebook, Threads and YouTube give an account's own numbers to apps. An
// account on one of them with none is waiting for its first ones, which is a different thing.
const GIVES_ACCOUNT_NUMBERS: Platform[] = ["instagram", "facebook", "threads", "youtube"];

// Which days an account's numbers cover, when that isn't the whole period. Yesterday is the
// newest day any platform has finished counting.
function countedDays(insights: NonNullable<Account["insights"]>, start: string, end: string) {
  const at = (iso: string) => Date.parse(iso) / 86_400_000;
  const late = at(end) - at(insights.until) > 1;
  if (insights.since > start) return late ? `Counted ${day(insights.since)} to ${day(insights.until)}` : `Counted since ${day(insights.since)}`;
  if (late) return `Counted up to ${day(insights.until)}`;
  const span = at(insights.until) - at(insights.since) + 1;
  return insights.days < span ? `${insights.days} of ${span} days counted` : null;
}

function AccountActivity({ accounts, days, start, end, missing }: { accounts: Account[]; days: number; start: string; end: string; missing: Account[] }) {
  const notListed = [...new Set(missing.filter((a) => !GIVES_ACCOUNT_NUMBERS.includes(a.platform)).map((a) => a.platform_name))];
  const waiting = missing.filter((a) => GIVES_ACCOUNT_NUMBERS.includes(a.platform));
  const shown = (key: "views" | "reach_per_day" | "profile_views" | "interactions" | "watch_minutes" | "subscribers_gained") => accounts.some((a) => a.insights?.[key] !== null && a.insights?.[key] !== undefined);
  const columns = ([
    { key: "views", label: "Views", title: "Times the account's posts and profile were seen" },
    { key: "reach_per_day", label: "Reach per day", title: "People reached on an average day" },
    { key: "profile_views", label: "Profile visits", title: "Visits to the account's profile" },
    { key: "interactions", label: "Interactions", title: "Likes, comments, shares, saves and replies in these days, on posts of any age. Engagements counts only the posts published in these days, up to now, so the two differ." },
    { key: "watch_minutes", label: "Watch time", title: "How long the channel's videos were watched (YouTube)" },
    { key: "subscribers_gained", label: "New subscribers", title: "Subscribers the channel gained (YouTube). The ones it lost are not taken off." },
  ] as const).filter((c) => shown(c.key));
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[680px] text-[13px]">
        <thead>
          <tr className="text-left text-xs text-ps-subtle">
            <th className="px-4 py-2 font-medium">Account</th>
            {columns.map((c) => <Column key={c.key} label={c.label}>{c.title}</Column>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-ps-fg/[0.06]">
          {accounts.map((a) => {
            const covered = a.insights ? countedDays(a.insights, start, end) : null;
            return (
            <tr key={a.id}>
              <td className="px-4 py-2.5">
                <AccountLabel account={a} note={covered ? <span className="block text-[11px] text-ps-subtle">{covered}</span> : null} />
              </td>
              {columns.map((c) => {
                const value = a.insights?.[c.key];
                return <td key={c.key} className="px-3 py-2.5 text-right tabular-nums text-ps-text">{value !== null && value !== undefined ? (c.key === "watch_minutes" ? watchTime(value) : count(value)) : ""}</td>;
              })}
            </tr>
            );
          })}
        </tbody>
      </table>
      <p className="px-4 pb-3 pt-1 text-[11px] text-ps-subtle">
        Everything that happened on the account in the last {days} days, on posts of any age, as each platform counts it.
        {notListed.length > 0 && <> Not listed: {listOf(notListed)}. Post Social gets no whole-account numbers from {notListed.length === 1 ? "it" : "them"}.</>}
        {waiting.length > 0 && <> Nothing received yet for {accountNames(waiting)}.</>}
      </p>
    </div>
  );
}

const AUDIENCE_PARTS = [
  { key: "country", label: "Top countries" },
  { key: "city", label: "Top cities" },
  { key: "age", label: "Age" },
  { key: "gender", label: "Gender" },
  { key: "traffic", label: "Where views come from" },
] as const;
const GENDERS: Record<string, string> = { F: "Women", M: "Men", U: "Not shared" };

// Who follows the account, as the platform reports it (Instagram and Threads, for accounts
// with at least 100 followers), or who watches a YouTube channel and how they found it.
function AudienceCard({ account: a }: { account: Account }) {
  const parts = AUDIENCE_PARTS.filter((p) => a.audience?.[p.key]?.length);
  return (
    <li className={cn("bg-ps-surface p-4", ALONE_IN_ROW.lg)}>
      <AccountLabel account={a} note={<span className="block text-[11px] text-ps-subtle">{a.platform === "youtube" ? "Viewers, last 90 days" : "Followers, as of now"}</span>} />
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        {parts.map((p) => {
          const list = a.audience![p.key]!.slice(0, 5);
          const total = a.audience![p.key]!.reduce((t, r) => t + r.value, 0);
          return (
            <div key={p.key}>
              <p className="text-[11px] text-ps-subtle">{p.label}</p>
              <ul className="mt-1.5 space-y-1">
                {list.map((r) => (
                  <li key={r.label} className="text-[12px]">
                    <div className="flex justify-between gap-2">
                      <span className="truncate text-ps-text">{p.key === "gender" ? GENDERS[r.label] ?? r.label : r.label}</span>
                      <span className="tabular-nums text-ps-muted">{total ? percent(r.value / total) : count(r.value)}</span>
                    </div>
                    <div className="mt-0.5 h-1 rounded-full bg-ps-segment">
                      <div className="h-1 rounded-full" style={{ width: `${total ? Math.max(2, (r.value / total) * 100) : 0}%`, background: PLATFORM_COLORS[a.platform] }} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </li>
  );
}

// ---------- Posts ----------

function PostsTab({ total, posts, sort, href, showSources, manageIn, handles, days, except = "" }: { total: number; posts: Post[]; sort: string; href: (next: Record<string, string | null>) => string; showSources: boolean; manageIn: string | null; handles: Handles; days: number; except?: string }) {
  return (
    <Card>
      <CardHeader
        title={`Posts · ${count(total)}`}
        info={`Every post published on your connected accounts in the last ${days} days, including posts made outside Post Social.${except} Each one lists the numbers its platform reports, counted up to now. ${RATE}`}
        action={
          <nav aria-label="Sort" className="flex items-center gap-3 text-xs">
            <span className="text-ps-subtle">Sort by</span>
            {POST_SORTS.map((s) => (
              <Link key={s.id} href={href({ sort: s.id === "newest" ? null : s.id })} aria-current={s.id === sort ? "page" : undefined} className={s.id === sort ? "relative font-medium text-ps-plum-soft" : "relative text-ps-muted hover:text-ps-text"}>{s.label}<LinkPending className="-bottom-1" /></Link>
            ))}
          </nav>
        }
      />
      {posts.length ? (
        <ul className="divide-y divide-ps-fg/[0.06]">
          {posts.map((p) => <PostRow key={p.destination_id} post={p} showSources={showSources} manageIn={manageIn} handle={handles.get(p.account_id)} />)}
        </ul>
      ) : (
        <Empty>No published posts in this period yet. Numbers appear a few minutes after a post goes live.</Empty>
      )}
      {total > posts.length && <p className="border-t border-ps-fg/[0.06] px-4 py-2.5 text-[11px] text-ps-subtle">Showing the first {count(posts.length)} of {count(total)}, in this order. Pick a platform or a shorter period to narrow the list.</p>}
    </Card>
  );
}

// `handle` tells apart accounts that share a name. The time is the viewer's own.
export function PostRow({ post, showSources, manageIn, handle }: { post: Post; showSources: boolean; manageIn?: string | null; handle?: string | null }) {
  const results = resultsOf(post.platform, post.stats);
  const inBrowser = useInBrowser();
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <PlatformCardIcon platform={post.platform} size="sm" className="mt-0.5 flex-none" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-ps-text">{post.caption || `${FORMAT_LABELS[post.format]} post`}</p>
        <p className="mt-0.5 text-[11px] text-ps-subtle">
          {post.account}{handle && handle !== post.account ? ` (${handle})` : ""} · {inBrowser ? localTime(post.published_at) : day(post.published_at)} · {FORMAT_LABELS[post.format]}
          {post.outside && <> · Posted outside Post Social</>}
          {post.live_url && <> · <a className="text-ps-plum-soft hover:underline" href={post.live_url} target="_blank" rel="noreferrer">View post</a></>}
          {manageIn && post.youtube_video_id && <> · <Link className="text-ps-plum-soft hover:underline" href={`/beta/accounts/${post.account_id}/videos/${post.youtube_video_id}`}>Edit on YouTube</Link></>}
          {showSources ? <> · {SOURCE_LABELS[post.source]}</> : post.source && post.source !== "public" && <> · From {PLATFORM_SOURCES[post.platform]}</>}
        </p>
        <ul aria-label="Results" className="mt-2 flex flex-wrap gap-1.5">
          {post.reach !== null && (
            <li className="rounded-full bg-ps-segment px-2 py-0.5 text-[11px] text-ps-muted">
              <span className="font-medium tabular-nums text-ps-text">{count(post.reach)}</span> reached
            </li>
          )}
          {/* A post with nothing to show says so, instead of an empty line that reads like zero. */}
          {post.reach === null && results.length === 0 && (post.watch_minutes === null || post.watch_minutes === undefined) && <li className="text-[11px] text-ps-subtle">No numbers read yet</li>}
          {results.map((r) => (
            <li key={r.label} className="rounded-full bg-ps-segment px-2 py-0.5 text-[11px] text-ps-muted">
              <span className="font-medium tabular-nums text-ps-text">{count(r.value)}</span> {r.label}
            </li>
          ))}
          {post.watch_minutes !== null && post.watch_minutes !== undefined && (
            <li className="rounded-full bg-ps-segment px-2 py-0.5 text-[11px] text-ps-muted">
              <span className="font-medium tabular-nums text-ps-text">{watchTime(post.watch_minutes)}</span> watched
            </li>
          )}
          {post.avg_view_seconds !== null && post.avg_view_seconds !== undefined && (
            <li className="rounded-full bg-ps-segment px-2 py-0.5 text-[11px] text-ps-muted">
              <span className="font-medium tabular-nums text-ps-text">{viewLength(post.avg_view_seconds)}</span> average view
              {post.avg_view_percent !== null && post.avg_view_percent !== undefined && <> ({Math.round(post.avg_view_percent)}%)</>}
            </li>
          )}
        </ul>
      </div>
      {post.engagement_rate !== null && (
        <div className="flex-none text-right">
          <p className="text-sm font-semibold tabular-nums text-ps-text">{percent(post.engagement_rate)}</p>
          <p className="text-[11px] text-ps-subtle">engagement rate</p>
        </div>
      )}
    </li>
  );
}

// ---------- Growth ----------

// The Growth tab's cards sit two to a row, with the list's own colour showing between them as
// divider lines. A last card left alone in its row takes the whole row, or that colour fills
// the empty half and reads as a missing card. Written out in full so Tailwind keeps both.
const ALONE_IN_ROW = { sm: "sm:last:odd:col-span-2", lg: "lg:last:odd:col-span-2" };

function Growth({ data }: { data: AnalyticsData }) {
  const counted = data.accounts.filter((a) => a.followers !== null);
  return (
    <>
      <Card>
        <CardHeader title="Followers" info={`The big number is today's count. The line is the count on each day of the last ${data.days} days: point anywhere along it for that day's number. Counts are saved once a day from when an account is connected, so a newer account has a shorter line.`} action={<Period days={data.days} />} />
        {counted.length ? (
          <ul className="grid gap-px bg-ps-fg/[0.06] sm:grid-cols-2">
            {counted.map((a) => <GrowthCard key={a.id} account={a} days={data.days} today={data.period_end} />)}
          </ul>
        ) : (
          <Empty>
            {data.accounts.length && data.accounts.every((a) => a.followers_note === "needs_card")
              ? "X follower counts show once you add a card on the Billing page."
              : "Follower counts are saved once a day from when an account is connected. The first ones appear within a day."}
          </Empty>
        )}
      </Card>
      {data.accounts.some((a) => a.audience) && (
        <Card>
          <CardHeader title="Audience" info="Who follows each account, as the platform reports it now. It does not change with the period. Instagram and Threads share this for accounts with at least 100 followers. For a YouTube channel it is who watched in the last 90 days, and where those views came from." />
          <ul className="grid gap-px bg-ps-fg/[0.06] lg:grid-cols-2">
            {data.accounts.filter((a) => a.audience).map((a) => <AudienceCard key={a.id} account={a} />)}
          </ul>
        </Card>
      )}
      {data.build_up && (
        <Card>
          <CardHeader title="How engagement builds up after posting" info="How quickly your posts collect their engagement. Day 1 is the day a post goes out (in UTC), so 55% at day 1 means that by the end of that day a typical post has 55% of all the engagement it gets in its first 30 days. It is worked out from posts made in Post Social at least 30 days ago, so it does not change with the period." action={<span className="flex-none text-[11px] text-ps-subtle">Posts 30 days or older</span>} />
          <BuildUp curve={data.build_up} />
        </Card>
      )}
    </>
  );
}

function GrowthCard({ account: a, days, today }: { account: Account; days: number; today: string }) {
  const change = a.change_in_period ?? a.change_since_start;
  return (
    <li className={cn("bg-ps-surface p-4", ALONE_IN_ROW.sm)}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1"><AccountLabel account={a} /></div>
        <span className="text-lg font-semibold tabular-nums text-ps-text">{count(a.followers!)}</span>
      </div>
      {a.history.length > 1 && <FollowerLine name={a.handle ? `${a.name} (${handleOf(a.handle)})` : a.name} color={PLATFORM_COLORS[a.platform]} points={a.history} today={today} />}
      <p className="mt-2 text-[11px] text-ps-subtle">
        {change !== null ? <span className={change > 0 ? "text-ps-live-text" : change < 0 ? "text-ps-failed-text" : ""}>{signed(change)} </span> : null}
        {a.change_in_period !== null ? `in the last ${days} days` : change !== null && a.tracking_since ? `since ${day(a.tracking_since)}, when counting started` : a.tracking_since && a.tracking_since !== today ? `Counted once, on ${day(a.tracking_since)}` : "Counting started today"}
        {a.change_7_days !== null && a.change_in_period !== null && days > 7 ? ` · ${signed(a.change_7_days)} in the last 7 days` : ""}
      </p>
    </li>
  );
}

function BuildUp({ curve }: { curve: NonNullable<AnalyticsData["build_up"]> }) {
  const scrub = useScrub(curve.length);
  const active = scrub.active;
  return (
    <div className="px-4 py-4">
      <div className="relative flex items-end gap-3 rounded-md outline-none focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-ps-plum" role="group" aria-label="How engagement builds up after posting. Use the left and right arrow keys to read each day." {...scrub.props}>
        {curve.map((c, i) => (
          <div key={c.day} className={cn("flex flex-1 flex-col items-center gap-1.5 transition-opacity", active !== null && active !== i && "opacity-50")} onPointerEnter={() => scrub.set(i)} onPointerDown={() => scrub.set(i)}>
            <span className="text-xs tabular-nums text-ps-text">{percent(c.share)}</span>
            <div className="flex h-28 w-full items-end rounded-md bg-ps-segment">
              <div className="w-full rounded-md bg-ps-plum" style={{ height: `${c.share * 100}%` }} />
            </div>
            <span className="text-[11px] text-ps-subtle">Day {c.day}</span>
          </div>
        ))}
        {active !== null && (
          <ChartTip x={(active + 0.5) / curve.length} bottom="calc(100% - 1rem)" wide>
            <p className="font-medium text-ps-text">{curve[active].day === 1 ? "By the end of the day it went out" : `By the end of day ${curve[active].day}`}</p>
            <p className="mt-0.5">A typical post has {percent(curve[active].share)} of the engagement it gets in its first 30 days. From {posted(curve[active].posts)}.</p>
          </ChartTip>
        )}
      </div>
      <p className="mt-3 text-[11px] text-ps-subtle">Share of a post&apos;s 30-day engagements it has reached by each day. Day 1 is the day it went out. From {posted(curve[curve.length - 1].posts)} made in Post Social with a full 30 days of numbers.</p>
    </div>
  );
}

// ---------- Best times ----------

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const SLOTS = ["12–3 AM", "3–6 AM", "6–9 AM", "9 AM–12 PM", "12–3 PM", "3–6 PM", "6–9 PM", "9 PM–12 AM"];
// A slot needs this many posts before it can be called the best: one lucky post isn't a pattern.
const ENOUGH_POSTS = 3;
// The viewer's time zone as people say it ("EST"); empty while the page renders on the server.
function useZone() {
  return useSyncExternalStore(noSubscribe, () => new Intl.DateTimeFormat("en-US", { timeZoneName: "short" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value ?? "", () => "");
}

// The viewer's offset from UTC, in minutes (0 while the page renders on the server).
function useOffset() {
  return useSyncExternalStore(noSubscribe, () => -new Date().getTimezoneOffset(), () => 0);
}

// The hours of the week joined into the page's three-hour local slots. A slot's rate is its
// posts' engagements over the followers they went out to, the same weighting as every other
// rate on the page.
export function bestTimeGrid(times: AnalyticsData["best_times"], offsetMinutes: number) {
  const cells = new Map<string, { posts: number; engagements: number; audience: number }>();
  for (const t of times) {
    const { weekday, slot } = localSlot(t.hour_of_week_utc, offsetMinutes);
    const key = `${weekday}:${slot}`;
    const cell = cells.get(key) ?? { posts: 0, engagements: 0, audience: 0 };
    cell.posts += t.posts;
    cell.engagements += t.engagements;
    cell.audience += t.audience;
    cells.set(key, cell);
  }
  return new Map([...cells].map(([key, c]) => [key, { posts: c.posts, rate: c.audience ? c.engagements / c.audience : 0 }]));
}

// The same slots from each post's own moment, in the viewer's time zone: the browser knows
// which side of a clock change every post fell on, which one offset for them all can't.
export function localTimeGrid(times: Array<[number, number, number]>) {
  const cells = new Map<string, { posts: number; engagements: number; audience: number }>();
  for (const [at, engagements, audience] of times) {
    const d = new Date(at * 1000);
    const key = `${(d.getDay() + 6) % 7}:${Math.floor(d.getHours() / 3)}`;
    const cell = cells.get(key) ?? { posts: 0, engagements: 0, audience: 0 };
    cell.posts += 1;
    cell.engagements += engagements;
    cell.audience += audience;
    cells.set(key, cell);
  }
  return new Map([...cells].map(([key, c]) => [key, { posts: c.posts, rate: c.audience ? c.engagements / c.audience : 0 }]));
}

function BestTimes({ data, onePlatform }: { data: AnalyticsData; onePlatform: boolean }) {
  const offset = useOffset();
  const zone = useZone();
  const inBrowser = useInBrowser();
  const grid = inBrowser && data.rated_times ? localTimeGrid(data.rated_times) : bestTimeGrid(data.best_times, offset);
  const [at, setAt] = useState<string | null>(null);
  // Shade by rank, not by size: one very high slot would otherwise leave all the others looking
  // alike. Only slots with enough posts are ranked; one lucky post must not be the brightest
  // box on the page, so a slot with fewer is pale whatever its rate.
  const ranked = [...new Set([...grid.values()].filter((c) => c.posts >= ENOUGH_POSTS).map((c) => c.rate))].sort((a, b) => a - b);
  const shade = (cell: { posts: number; rate: number }) => (cell.posts < ENOUGH_POSTS ? 0.08 : ranked.length > 1 ? 0.28 + 0.62 * (ranked.indexOf(cell.rate) / (ranked.length - 1)) : 0.9);
  const slots = [...grid.entries()];
  const steady = slots.filter(([, c]) => c.posts >= ENOUGH_POSTS);
  const best = (steady.length ? steady : slots).sort((a, b) => b[1].rate - a[1].rate)[0];
  const name = (key: string, names = WEEKDAYS) => `${names[Number(key.split(":")[0])]} ${SLOTS[Number(key.split(":")[1])]}`;
  const read = at ? grid.get(at) : undefined;
  const span = `the last ${data.days} days`;
  return (
    <>
      <Card>
        <CardHeader title="When your posts do best" info={`Each box is a three-hour slot on a day of the week. Its number is the engagement rate of the posts you published in that slot in ${span}. Brighter boxes did better. A pale box has fewer than ${ENOUGH_POSTS} posts, too few to rank, and an empty box has none. ${RATE}`} action={<Period days={data.days} />} />
        {grid.size ? (
          <div className="px-4 py-4">
            {best && (
              <p className="mb-3 text-ps-muted">
                Your best slot so far is <span className="font-medium text-ps-text">{name(best[0])}</span>, at {percent(best[1].rate)} engagement rate from {posted(best[1].posts)}.
                {!steady.length && " That is too few posts to rely on yet."}
              </p>
            )}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] table-fixed border-separate border-spacing-1 text-[11px]" onPointerLeave={(e) => e.pointerType === "mouse" && setAt(null)}>
                <thead>
                  <tr>
                    <th className="w-10" />
                    {SLOTS.map((s) => <th key={s} scope="col" className="whitespace-nowrap font-normal text-ps-subtle">{s}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {WEEKDAYS.map((w, d) => (
                    <tr key={w}>
                      <th scope="row" className="pr-2 text-left font-normal text-ps-subtle">{w}</th>
                      {SLOTS.map((s, slot) => {
                        const key = `${d}:${slot}`;
                        const cell = grid.get(key);
                        return (
                          <td
                            key={s}
                            aria-label={cell ? `${name(key, DAY_NAMES)}: ${percent(cell.rate)} from ${posted(cell.posts)}` : `${name(key, DAY_NAMES)}: no posts`}
                            onPointerEnter={() => setAt(cell ? key : null)}
                            onPointerDown={() => setAt(cell ? key : null)}
                            // Reachable with the Tab key too, so the post count isn't mouse-only.
                            tabIndex={cell ? 0 : undefined}
                            onFocus={() => cell && setAt(key)}
                            onBlur={() => setAt((now) => (now === key ? null : now))}
                            className={cn("h-8 rounded-md bg-ps-segment text-center tabular-nums focus-visible:outline focus-visible:outline-1 focus-visible:outline-ps-fg/60", at === key && "outline outline-1 outline-ps-fg/40")}
                          >
                            {cell && (
                              <span className={cn("flex h-full w-full items-center justify-center rounded-md", cell.posts < ENOUGH_POSTS ? "text-ps-subtle" : "text-ps-text")} style={{ background: `rgb(var(--ps-plum) / ${shade(cell).toFixed(2)})` }}>
                                {percent(cell.rate)}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 min-h-4 text-[11px] text-ps-subtle" role="status">
              {read && at ? (
                <><span className="font-medium text-ps-text">{name(at, DAY_NAMES)}</span>: {percent(read.rate)} engagement rate from {posted(read.posts)}{read.posts < ENOUGH_POSTS ? ", too few to rely on yet" : ""}.</>
              ) : (
                <>Point at a box to see how many posts it is based on. Times are in your time zone{zone ? ` (${zone})` : ""}.</>
              )}
            </p>
            {!onePlatform && <p className="mt-1 text-[11px] text-ps-subtle">This mixes all your accounts. Pick a platform at the top to see its own best times.</p>}
          </div>
        ) : (
          <Empty>This fills in as your posts collect engagement and follower counts.</Empty>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {data.formats.length > 0 && (
          <Card>
            <CardHeader title="Formats" info={`The engagement rate of each kind of post you published in ${span}, best first, with how many posts it is based on. ${RATE}`} action={<Period days={data.days} />} />
            <ul className="flex flex-col gap-2.5 px-4 py-4">
              {data.formats.map((f) => (
                <li key={f.format}>
                  <div className="flex justify-between text-xs"><span className="text-ps-text">{FORMAT_LABELS[f.format]}</span><span className="tabular-nums text-ps-muted"><span className="text-ps-text">{percent(f.engagement_rate)}</span> · {posted(f.posts)}</span></div>
                  <div className="mt-1 h-2 rounded-full bg-ps-segment"><div className="h-2 rounded-full bg-ps-plum" style={{ width: `${data.formats[0].engagement_rate ? (f.engagement_rate / data.formats[0].engagement_rate) * 100 : 0}%` }} /></div>
                </li>
              ))}
            </ul>
            <p className="px-4 pb-3 text-[11px] text-ps-subtle">Engagement rate of each kind of post.</p>
          </Card>
        )}
        {(data.cadence.length > 0 || data.posts_by_platform.length > 0) && (
          <Card>
            <CardHeader title="How often to post" info={`The whole weeks (Monday to Sunday) in ${span}, grouped by how many posts went out on a platform that week. Weeks the period cuts short are left out, because their count is only part of a week. The percentage is the engagement rate of the posts from those weeks. If busier weeks show a lower rate, each post got less attention. A group needs at least two weeks before it is called the best.`} action={<Period days={data.days} />} />
            {data.cadence.length > 0 ? <Cadence cadence={data.cadence} /> : <Empty>This needs at least one whole week, Monday to Sunday, with posts in it. Pick a longer period.</Empty>}
          </Card>
        )}
      </div>
    </>
  );
}

// "How often to post", one small table per platform: the kind of week (how many posts went
// out), how many weeks were like that, and how those weeks' posts did on average.
function Cadence({ cadence }: { cadence: AnalyticsData["cadence"] }) {
  return (
    <div className="overflow-x-auto px-4 py-3">
      <table className="w-full min-w-[340px] text-[12px]">
        <thead>
          <tr className="text-left text-[11px] text-ps-subtle">
            <th scope="col" className="py-1.5 font-medium">Posts in a week</th>
            <th scope="col" className="px-3 py-1.5 text-right font-medium">Weeks like that</th>
            <th scope="col" className="py-1.5 text-right font-medium">Engagement rate</th>
          </tr>
        </thead>
        {cadence.map((c) => {
          // "Best" needs something to be best of, and more than one week behind it.
          const solid = c.buckets.filter((b) => b.weeks >= 2);
          const top = c.buckets.length > 1 && solid.length ? Math.max(...solid.map((b) => b.engagement_rate)) : null;
          return (
            <tbody key={c.platform} className="border-t border-ps-fg/[0.06]">
              <tr>
                <th scope="rowgroup" colSpan={3} className="pb-1 pt-3 text-left font-normal">
                  <span className="inline-flex items-center gap-2 text-ps-text"><PlatformCardIcon platform={c.platform} size="sm" className="h-4 w-4" />{c.platform_name}</span>
                </th>
              </tr>
              {c.buckets.map((b) => (
                <tr key={b.bucket}>
                  <td className="py-1 pl-6 text-ps-muted">{CADENCE_LABELS[b.bucket] ?? b.bucket}</td>
                  <td className="px-3 py-1 text-right tabular-nums text-ps-muted">{b.weeks}</td>
                  <td className="py-1 text-right tabular-nums text-ps-text">
                    {top !== null && top > 0 && b.weeks >= 2 && b.engagement_rate === top && <span className="mr-2 text-[11px] text-ps-live-text">Best so far</span>}
                    {percent(b.engagement_rate)}
                  </td>
                </tr>
              ))}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}
