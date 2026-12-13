import { describe, expect, it } from "vitest";
import type { Sql } from "../../../backend/lib/access";
import { answerComment, facebookComment, runInboxSweep, subscribeAccounts, threadsComment, type InboxDeps } from "./runner";

const account = { id: "acc", workspace_id: "w1", platform: "instagram", display_name: "Maker", external_account_id: "app-scoped", webhook_id: "1784" };
const automation = {
  id: "auto1", workspace_id: "w1", connected_account_id: "acc", platform_post_id: null, keywords: ["guide"], match_mode: "word", exclude_keywords: [],
  created_at: "2026-11-01T00:00:00Z", dm_message: "Hi {username}, here you go", dm_variations: [], dm_buttons: [{ label: "Get it", url: "https://example.com/g" }],
  comment_reply: "Sent you a DM", comment_reply_variations: [], repeat_mode: "once",
};

// A stand-in database for one account and one automation; records every write.
function fakeSql(opts: { alreadySent?: number; claimed?: boolean; platform?: string; counted?: string | Error; rule?: Record<string, unknown> } = {}) {
  const acct = { ...account, platform: opts.platform ?? "instagram", ...(opts.platform === "facebook" ? { external_account_id: "page1", webhook_id: "page1" } : {}), ...(opts.platform === "threads" ? { external_account_id: "t1", webhook_id: "t1", handle: "maker" } : {}) };
  const writes: Array<{ query: string; params: unknown[] }> = [];
  const sql = (async (query: string, params: unknown[]) => {
    if (query.includes("FROM public.connected_accounts a LEFT JOIN public.inbox_accounts")) return [acct];
    if (query.includes("FROM public.comment_automations WHERE connected_account_id")) return [{ ...automation, ...opts.rule }];
    if (query.includes("count(*)::int AS n FROM public.automation_runs")) return [{ n: opts.alreadySent ?? 0 }];
    if (query.includes("INSERT INTO public.automation_runs")) {
      writes.push({ query, params });
      return opts.claimed === false ? [] : [{ id: "run1" }];
    }
    // Counting the person toward this month's bill (reserve_automation_person).
    if (query.includes("public.reserve_automation_person")) {
      writes.push({ query, params });
      if (opts.counted instanceof Error) throw opts.counted;
      return [{ reserve_automation_person: opts.counted ?? "new" }];
    }
    if (query.includes("FROM public.inbox_accounts ia JOIN")) return [{ ...acct, webhook_id: null }];
    if (query.includes("INSERT INTO public.contacts")) return [{ id: "ct1" }];
    if (query.includes("INSERT INTO public.conversations")) return [{ id: "cv1" }];
    if (query.includes("INSERT INTO public.messages")) {
      writes.push({ query, params });
      return [{ id: "m1" }];
    }
    writes.push({ query, params });
    return [];
  }) as Sql;
  return { sql, writes };
}

function fakeGraph() {
  const calls: Array<{ url: string; body: unknown }> = [];
  const http = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url: String(url), body: init.body ? JSON.parse(String(init.body)) : null });
    if (String(url).includes("me?fields=user_id")) return new Response(JSON.stringify({ user_id: "1784" }));
    return new Response(JSON.stringify({ success: true, message_id: "m1", id: "r1" }));
  }) as typeof fetch;
  return { http, calls };
}

const deps = (db: ReturnType<typeof fakeSql>, graph: ReturnType<typeof fakeGraph>): InboxDeps => ({
  sql: db.sql, http: graph.http, setting: () => "", token: async () => "tok", linkBase: "https://www.postsocial.xyz/", random: () => 0.5,
});

const comment = { id: "c1", text: "GUIDE please", from: { id: "fan", username: "jay" }, media: { id: "p1" } };

describe("comment-to-DM", () => {
  it("DMs the commenter a tracked link button, then replies publicly", async () => {
    const db = fakeSql();
    const graph = fakeGraph();
    expect(await answerComment(deps(db, graph), "1784", comment)).toBe("sent");
    const [dm, reply] = graph.calls;
    expect(dm.url).toBe("https://graph.instagram.com/v25.0/me/messages");
    const message = (dm.body as { recipient: unknown; message: { attachment: { payload: { text: string; buttons: Array<{ url: string; title: string }> } } } });
    expect(message.recipient).toEqual({ comment_id: "c1" });
    expect(message.message.attachment.payload.text).toBe("Hi @jay, here you go");
    expect(message.message.attachment.payload.buttons[0].title).toBe("Get it");
    expect(message.message.attachment.payload.buttons[0].url).toMatch(/^https:\/\/www\.postsocial\.xyz\/l\/[A-Za-z0-9]{10}$/);
    expect(reply.url).toBe("https://graph.instagram.com/v25.0/c1/replies");
    const link = db.writes.find((w) => w.query.includes("INSERT INTO public.tracked_links"))!;
    expect(link.params.slice(1)).toEqual(["w1", "auto1", "run1", "https://example.com/g"]);
    const done = db.writes.find((w) => w.query.includes("UPDATE public.automation_runs SET status"))!;
    expect(done.params.slice(1)).toEqual(["sent", null, "Hi @jay, here you go", "sent"]);
    // The DM also shows in the commenter's conversation, marked as sent by the automation.
    const logged = db.writes.find((w) => w.query.includes("INSERT INTO public.messages"))!;
    expect(logged.params.slice(2, 7)).toEqual(["out", "m1", "Hi @jay, here you go", "[]", "automation"]);
  });

  it("with steps, the first DM carries one tap button and the links wait for the reward message", async () => {
    const db = fakeSql({ rule: { collect_email: true, opening_button: "Yes please" } });
    const graph = fakeGraph();
    expect(await answerComment(deps(db, graph), "1784", comment)).toBe("sent");
    const message = (graph.calls[0].body as { recipient: unknown; message: { attachment: { payload: { text: string; buttons: unknown[] } } } });
    expect(message.recipient).toEqual({ comment_id: "c1" });
    expect(message.message.attachment.payload).toEqual({ template_type: "button", text: "Hi @jay, here you go", buttons: [{ type: "postback", title: "Yes please", payload: "flow:run1" }] });
    expect(db.writes.some((w) => w.query.includes("INSERT INTO public.tracked_links"))).toBe(false);
    // The run waits for the tap.
    const done = db.writes.find((w) => w.query.includes("UPDATE public.automation_runs SET status"))!;
    expect(done.query).toContain("stage = CASE WHEN $2 = 'sent' THEN 'opened' END");
    expect(done.params.slice(1)).toEqual(["sent", null, "Hi @jay, here you go", "sent"]);
    // Without steps nothing about the run's stage is written.
    const plain = fakeSql();
    await answerComment(deps(plain, fakeGraph()), "1784", comment);
    expect(plain.writes.find((w) => w.query.includes("UPDATE public.automation_runs SET status"))!.query).not.toContain("stage");
  });

  it("never answers the account's own comments", async () => {
    const graph = fakeGraph();
    expect(await answerComment(deps(fakeSql(), graph), "1784", { ...comment, from: { id: "1784" } })).toBe("own comment");
    expect(graph.calls).toHaveLength(0);
  });

  it("DMs each person once, and never twice for one comment", async () => {
    const graph = fakeGraph();
    expect(await answerComment(deps(fakeSql({ alreadySent: 1 }), graph), "1784", comment)).toBe("skipped");
    expect(await answerComment(deps(fakeSql({ claimed: false }), graph), "1784", comment)).toBe("already handled");
    expect(graph.calls).toHaveLength(0);
  });

  it("counts the person toward this month before the DM goes, with the prices and whether charging has started", async () => {
    const db = fakeSql();
    const graph = fakeGraph();
    expect(await answerComment({ ...deps(db, graph), setting: (name) => (name === "AUTOMATION_CHARGES_FROM" ? "2026-01-01" : "") }, "1784", comment)).toBe("sent");
    const reserved = db.writes.find((w) => w.query.includes("reserve_automation_person"))!;
    expect(reserved.params).toEqual(["w1", "acc", "fan", true, 100, 1000, 20, 5]);
    // Counted before anything is sent.
    expect(db.writes.indexOf(reserved)).toBeLessThan(db.writes.findIndex((w) => w.query.includes("INSERT INTO public.tracked_links")));
    // An environment set to start later: the person is still counted, as not charged for.
    const free = fakeSql();
    await answerComment({ ...deps(free, fakeGraph()), setting: (name) => (name === "AUTOMATION_CHARGES_FROM" ? "2999-01-01" : "") }, "1784", comment);
    expect(free.writes.find((w) => w.query.includes("reserve_automation_person"))!.params[3]).toBe(false);
    // No setting at all: charging is on (the date in the code has passed).
    const live = fakeSql();
    await answerComment(deps(live, fakeGraph()), "1784", comment);
    expect(live.writes.find((w) => w.query.includes("reserve_automation_person"))!.params[3]).toBe(true);
  });

  it("sends nothing past the monthly limit or the free people, and says why in the activity", async () => {
    for (const [counted, reason] of [
      ["over_cap", "Not sent: this workspace reached its monthly limit for automated DMs. Raise the limit on the Billing page, or sending starts again next month."],
      ["needs_card", "Not sent: this month's 100 free people are used up. Add a card on the Billing page to keep sending."],
    ]) {
      const db = fakeSql({ counted });
      const graph = fakeGraph();
      expect(await answerComment(deps(db, graph), "1784", comment)).toBe("skipped");
      expect(graph.calls).toHaveLength(0);
      const noted = db.writes.find((w) => w.query.includes("UPDATE public.automation_runs SET reason"))!;
      expect(noted.params).toEqual(["run1", reason]);
      // The run stays skipped: nothing marks it sent, and no conversation is logged.
      expect(db.writes.some((w) => w.query.includes("UPDATE public.automation_runs SET status") || w.query.includes("INSERT INTO public.messages"))).toBe(false);
    }
  });

  it("still DMs someone already counted this month, at no extra count", async () => {
    const db = fakeSql({ counted: "counted" });
    const graph = fakeGraph();
    expect(await answerComment(deps(db, graph), "1784", comment)).toBe("sent");
    expect(graph.calls[0].url).toBe("https://graph.instagram.com/v25.0/me/messages");
  });

  it("uncounts a person when their DM fails, unless they were already counted", async () => {
    const failing = (async (url: string) => (String(url).includes("me/messages") ? new Response(JSON.stringify({ error: { message: "This user can't be messaged" } }), { status: 400 }) : new Response("{}"))) as typeof fetch;
    const fresh = fakeSql();
    expect(await answerComment({ ...deps(fresh, fakeGraph()), http: failing }, "1784", comment)).toBe("failed");
    const released = fresh.writes.find((w) => w.query.includes("DELETE FROM public.automation_people"))!;
    expect(released.params).toEqual(["w1", "acc", "fan"]);
    const earlier = fakeSql({ counted: "counted" });
    expect(await answerComment({ ...deps(earlier, fakeGraph()), http: failing }, "1784", comment)).toBe("failed");
    expect(earlier.writes.some((w) => w.query.includes("DELETE FROM public.automation_people"))).toBe(false);
  });

  it("marks the run failed, without sending, when the person can't be counted", async () => {
    const db = fakeSql({ counted: new Error("connection reset") });
    const graph = fakeGraph();
    expect(await answerComment(deps(db, graph), "1784", comment)).toBe("failed");
    expect(graph.calls).toHaveLength(0);
    const failed = db.writes.find((w) => w.query.includes("UPDATE public.automation_runs SET status = 'failed'"))!;
    expect(failed.params[1]).toBe("Something went wrong on Post Social's side, so this DM wasn't sent. If it keeps happening, contact support.");
  });

  it("counts a comment with no author as its own person, and never counts Threads (no DMs there)", async () => {
    const db = fakeSql();
    await answerComment(deps(db, fakeGraph()), "1784", { id: "c9", text: "guide", media: { id: "p1" } });
    expect(db.writes.find((w) => w.query.includes("reserve_automation_person"))!.params[2]).toBe("comment:c9");
    const threads = fakeSql({ platform: "threads" });
    await answerComment(deps(threads, fakeGraph()), "t1", { id: "r1", text: "guide", from: { id: "jay", username: "jay" }, media: { id: "p1" } }, "threads");
    expect(threads.writes.some((w) => w.query.includes("reserve_automation_person"))).toBe(false);
  });

  it("ignores comments without a keyword", async () => {
    const graph = fakeGraph();
    expect(await answerComment(deps(fakeSql(), graph), "1784", { ...comment, text: "love this" })).toBe("no match");
    expect(graph.calls).toHaveLength(0);
  });

  it("subscribes a new account to comment and message webhooks", async () => {
    const db = fakeSql();
    const graph = fakeGraph();
    expect(await subscribeAccounts(deps(db, graph))).toBe(1);
    expect(graph.calls.map((c) => c.url)).toEqual([
      "https://graph.instagram.com/v25.0/me?fields=user_id,username",
      "https://graph.instagram.com/v25.0/me/subscribed_apps?subscribed_fields=comments,messages,messaging_postbacks",
    ]);
    const saved = db.writes.find((w) => w.query.includes("SET webhook_id"))!;
    expect(saved.params).toEqual(["acc", "1784", ["comments", "messages", "messaging_postbacks"]]);
  });

  it("keeps comments and DMs arriving when Instagram refuses the button-tap field, and tries the full list again a day later", async () => {
    const db = fakeSql();
    const urls: string[] = [];
    const http = (async (url: string) => {
      urls.push(String(url));
      if (String(url).includes("me?fields=user_id")) return new Response(JSON.stringify({ user_id: "1784" }));
      if (String(url).includes("messaging_postbacks")) return new Response(JSON.stringify({ error: { message: "Invalid field" } }), { status: 400 });
      return new Response(JSON.stringify({ success: true }));
    }) as typeof fetch;
    expect(await subscribeAccounts({ ...deps(db, fakeGraph()), http })).toBe(1);
    expect(urls.at(-1)).toBe("https://graph.instagram.com/v25.0/me/subscribed_apps?subscribed_fields=comments,messages");
    const saved = db.writes.find((w) => w.query.includes("SET webhook_id"))!;
    expect(saved.params).toEqual(["acc", "1784", ["comments", "messages"]]);
    expect(saved.query).toContain("next_attempt_at = now() + interval '1 day'");
  });

  it("takes the webhook id over from a disconnected copy of the account, e.g. one moved to another workspace", async () => {
    const db = fakeSql();
    const sql = (async (query: string, params: unknown[]) => {
      if (query.includes("RETURNING ia.connected_account_id")) {
        db.writes.push({ query, params });
        return [{ connected_account_id: "old-acc" }];
      }
      return db.sql(query, params);
    }) as Sql;
    const logs: Array<[string, unknown]> = [];
    expect(await subscribeAccounts({ ...deps(db, fakeGraph()), sql, log: (message, data) => logs.push([message, data]) })).toBe(1);
    const release = db.writes.findIndex((w) => w.query.includes("RETURNING ia.connected_account_id"));
    const claim = db.writes.findIndex((w) => w.query.includes("SET webhook_id"));
    // Only a disconnected holder lets go, and before this account claims the id (a unique index).
    expect(db.writes[release].query).toContain("a.health = 'disconnected'");
    expect(db.writes[release].params).toEqual(["acc", "1784"]);
    expect(release).toBeLessThan(claim);
    expect(db.writes[claim].params).toEqual(["acc", "1784", ["comments", "messages", "messaging_postbacks"]]);
    expect(logs).toContainEqual(["inbox webhook taken over", { account: "acc", from: ["old-acc"] }]);
  });

  it("answers a Facebook Page comment the same way, by name, through the Page's Graph calls", async () => {
    const comment = facebookComment({ item: "comment", verb: "add", comment_id: "p1_c1", post_id: "page1_p1", parent_id: "page1_p1", from: { id: "psid9", name: "Jay Doe" }, message: "guide pls" })!;
    expect(comment).toEqual({ id: "p1_c1", text: "guide pls", from: { id: "psid9", name: "Jay Doe" }, media: { id: "page1_p1" }, parent_id: undefined });
    expect(facebookComment({ item: "comment", verb: "edited", comment_id: "x" })).toBeNull();
    expect(facebookComment({ item: "reaction", verb: "add" })).toBeNull();
    const db = fakeSql({ platform: "facebook" });
    const graph = fakeGraph();
    expect(await answerComment(deps(db, graph), "page1", comment, "facebook")).toBe("sent");
    const [dm, reply] = graph.calls;
    expect(dm.url).toBe("https://graph.facebook.com/v25.0/me/messages");
    expect((dm.body as { message: { attachment: { payload: { text: string } } } }).message.attachment.payload.text).toBe("Hi Jay Doe, here you go");
    expect(reply.url).toBe("https://graph.facebook.com/v25.0/p1_c1/comments");
    expect(db.writes.find((w) => w.query.includes("INSERT INTO public.automation_runs"))!.params[6]).toBe("Jay Doe");
    expect(await answerComment(deps(fakeSql({ platform: "facebook" }), fakeGraph()), "page1", { ...comment, from: { id: "page1" } }, "facebook")).toBe("own comment");
  });

  it("reads a Facebook comment's text from the Page when the webhook leaves it out, then answers it", async () => {
    const db = fakeSql({ platform: "facebook" });
    const event = { id: 19, platform: "facebook", entry_id: "page1", field: "feed",
      payload: { item: "comment", verb: "add", comment_id: "p1_c1", post_id: "page1_p1", parent_id: "page1_p1", from: { id: "psid9", name: "Jay Doe" } } };
    const sql = (async (query: string, params: unknown[]) => (query.includes("claim_inbox_events") ? [event] : db.sql(query, params))) as Sql;
    const graph = fakeGraph();
    const http = (async (url: string, init?: RequestInit) =>
      String(url).endsWith("p1_c1?fields=message") ? new Response(JSON.stringify({ message: "GUIDE please" })) : graph.http(url, init)) as typeof fetch;
    expect(await runInboxSweep({ ...deps(db, graph), sql, http })).toBe(1);
    const stored = db.writes.find((w) => w.query.includes("INSERT INTO public.inbox_comments"))!;
    expect(stored.params[8]).toBe("GUIDE please");
    expect(graph.calls[0].url).toBe("https://graph.facebook.com/v25.0/me/messages");
  });

  it("subscribes a Facebook Page to feed, message, echo and button-tap webhooks", async () => {
    const db = fakeSql({ platform: "facebook" });
    const graph = fakeGraph();
    expect(await subscribeAccounts(deps(db, graph))).toBe(1);
    expect(graph.calls.map((c) => c.url)).toEqual(["https://graph.facebook.com/v25.0/page1/subscribed_apps?subscribed_fields=feed,messages,message_echoes,messaging_postbacks"]);
    expect(db.writes.find((w) => w.query.includes("SET webhook_id"))!.params).toEqual(["acc", "page1", ["feed", "messages", "message_echoes", "messaging_postbacks"]]);
  });

  it("answers a Threads reply publicly only (Threads has no DMs), and never its own", async () => {
    const reply = threadsComment({ id: "r1", username: "jay", text: "GUIDE", root_post: { id: "post1" }, replied_to: { id: "post1" } })!;
    expect(reply).toEqual({ id: "r1", text: "GUIDE", from: { id: "jay", username: "jay" }, media: { id: "post1" }, parent_id: undefined });
    const db = fakeSql({ platform: "threads" });
    const graph = fakeGraph();
    expect(await answerComment({ ...deps(db, graph), wait: async () => {} }, "t1", reply, "threads")).toBe("sent");
    expect(graph.calls.map((c) => c.url)).toEqual([
      "https://graph.threads.net/v1.0/t1/threads?media_type=TEXT&reply_to_id=r1&text=Sent%20you%20a%20DM&access_token=tok",
      "https://graph.threads.net/v1.0/t1/threads_publish?creation_id=r1&access_token=tok",
    ]);
    expect(db.writes.find((w) => w.query.includes("UPDATE public.automation_runs SET status"))!.params).toEqual(["run1", "sent", null, null, "sent"]);
    expect(await answerComment(deps(fakeSql({ platform: "threads" }), fakeGraph()), "t1", { ...reply, from: { id: "Maker", username: "Maker" } }, "threads")).toBe("own comment");
  });
});
