import { describe, expect, it } from "vitest";
import type { Sql } from "../../../backend/lib/access";
import type { MessagingEvent } from "./inbox";
import { answerComment, answerMessage, facebookComment, messageTrigger, runInboxSweep, subscribeAccounts, threadsComment, type InboxDeps } from "./runner";

const account = { id: "acc", workspace_id: "w1", platform: "instagram", display_name: "Maker", external_account_id: "app-scoped", webhook_id: "1784" };
const automation = {
  id: "auto1", workspace_id: "w1", connected_account_id: "acc", platform_post_id: null, keywords: ["guide"], match_mode: "word", exclude_keywords: [],
  created_at: "2026-11-01T00:00:00Z", dm_message: "Hi {username}, here you go", dm_variations: [], dm_buttons: [{ label: "Get it", url: "https://example.com/g" }],
  comment_reply: "Sent you a DM", comment_reply_variations: [], repeat_mode: "once",
};

// A stand-in database for one account and one automation; records every write.
function fakeSql(opts: { alreadySent?: number; claimed?: boolean; platform?: string; counted?: string | Error; rule?: Record<string, unknown>; contact?: { username: string | null; name: string | null } } = {}) {
  const acct = { ...account, platform: opts.platform ?? "instagram", ...(opts.platform === "facebook" ? { external_account_id: "page1", webhook_id: "page1" } : {}), ...(opts.platform === "threads" ? { external_account_id: "t1", webhook_id: "t1", handle: "maker" } : {}) };
  const writes: Array<{ query: string; params: unknown[] }> = [];
  const asked: unknown[] = []; // which trigger's automations were looked up
  const sql = (async (query: string, params: unknown[]) => {
    if (query.includes("FROM public.connected_accounts a LEFT JOIN public.inbox_accounts")) return [acct];
    if (query.includes("FROM public.comment_automations WHERE connected_account_id")) {
      asked.push(params[1]);
      return [{ ...automation, ...opts.rule }];
    }
    if (query.includes("SELECT username, name FROM public.contacts")) return opts.contact ? [opts.contact] : [];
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
  return { sql, writes, asked };
}

function fakeGraph() {
  const calls: Array<{ url: string; body: unknown }> = [];
  const http = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url: String(url), body: init.body ? JSON.parse(String(init.body)) : null });
    if (String(url).includes("me?fields=user_id")) return new Response(JSON.stringify({ user_id: "1784" }));
    if (/\/fan\?fields=name/.test(String(url))) return new Response(JSON.stringify({ name: "Jay Doe", username: "jay" }));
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

describe("automations that start from a message", () => {
  const dmRule = { comment_reply: null, comment_reply_variations: [] };
  const from = (message: MessagingEvent["message"], more: Partial<MessagingEvent> = {}): MessagingEvent => ({ sender: { id: "fan" }, recipient: { id: "1784" }, timestamp: 1_797_000_000_000, message, ...more });
  const dm = from({ mid: "mid1", text: "Guide please" });
  const storyReply = from({ mid: "mid2", text: "love this, guide?", reply_to: { story: { id: "s1", url: "https://cdn.example/s1" } } });
  const storyMention = from({ mid: "mid3", attachments: [{ type: "story_mention", payload: { url: "https://cdn.example/m1" } }] });

  it("tells a typed DM, a story reply and a story mention apart, and leaves everything else alone", () => {
    expect(messageTrigger(dm, "instagram")).toEqual({ trigger: "dm", text: "Guide please" });
    expect(messageTrigger(storyReply, "instagram")).toEqual({ trigger: "story_reply", text: "love this, guide?" });
    expect(messageTrigger(storyMention, "instagram")).toEqual({ trigger: "story_mention", text: "" });
    // A reply to a message (not a story) is a DM like any other.
    expect(messageTrigger(from({ mid: "m", text: "guide", reply_to: { mid: "earlier" } }), "instagram")).toEqual({ trigger: "dm", text: "guide" });
    // Stories reach apps on Instagram only: on a Page the same shapes are a DM, or nothing.
    expect(messageTrigger(storyReply, "facebook")).toEqual({ trigger: "dm", text: "love this, guide?" });
    expect(messageTrigger(storyMention, "facebook")).toBeNull();
    for (const nothing of [
      from({ mid: "m", text: "guide", is_echo: true }), // our own send
      from({ mid: "m", text: "guide", is_deleted: true }),
      from({ mid: "m", is_unsupported: true }),
      from({ mid: "m", text: "Yes", quick_reply: { payload: "x" } }),
      from({ mid: "m", attachments: [{ type: "image", payload: { url: "https://cdn.example/i" } }] }), // a photo, no words
      from({ mid: "m", text: "   " }),
      from(undefined, { postback: { mid: "m", title: "Send it to me", payload: "flow:x" } }), // a button tap
      from(undefined), // a read receipt or a reaction
    ]) expect(messageTrigger(nothing, "instagram")).toBeNull();
  });

  it("DMs someone who sends the keyword, straight into their chat, with no public reply", async () => {
    const db = fakeSql({ rule: dmRule });
    const graph = fakeGraph();
    expect(await answerMessage(deps(db, graph), "1784", dm)).toBe("sent");
    expect(db.asked).toEqual(["dm"]);
    // Their handle isn't in the message, so it is read from Instagram for {username}.
    expect(graph.calls.map((c) => c.url)).toEqual(["https://graph.instagram.com/v25.0/fan?fields=name,username", "https://graph.instagram.com/v25.0/me/messages"]);
    const sent = graph.calls[1].body as { recipient: unknown; message: { attachment: { payload: { text: string; buttons: Array<{ title: string }> } } } };
    expect(sent.recipient).toEqual({ id: "fan" });
    expect(sent.message.attachment.payload.text).toBe("Hi @jay, here you go");
    expect(sent.message.attachment.payload.buttons[0].title).toBe("Get it");
    // The run is claimed by the message's id, with what they wrote.
    const run = db.writes.find((w) => w.query.includes("INSERT INTO public.automation_runs"))!;
    expect(run.params).toEqual(["w1", "auto1", "acc", "mid1", null, "fan", "jay", "Guide please", "Sending"]);
    expect(db.writes.find((w) => w.query.includes("UPDATE public.automation_runs SET status"))!.params.slice(1)).toEqual(["sent", null, "Hi @jay, here you go", "none"]);
    // It shows in their conversation, and no comment is marked as answered.
    expect(db.writes.find((w) => w.query.includes("INSERT INTO public.messages"))!.params.slice(2, 7)).toEqual(["out", "m1", "Hi @jay, here you go", "[]", "automation"]);
    expect(db.writes.some((w) => w.query.includes("UPDATE public.inbox_comments"))).toBe(false);
    // The person counts toward the month like anyone an automation DMs.
    expect(db.writes.find((w) => w.query.includes("reserve_automation_person"))!.params.slice(0, 3)).toEqual(["w1", "acc", "fan"]);
  });

  it("uses the handle already on the contact, and still sends when Instagram won't give one", async () => {
    const known = fakeGraph();
    await answerMessage(deps(fakeSql({ rule: dmRule, contact: { username: "jaydoe", name: null } }), known), "1784", dm);
    expect(known.calls.map((c) => c.url)).toEqual(["https://graph.instagram.com/v25.0/me/messages"]);
    expect((known.calls[0].body as { message: { attachment: { payload: { text: string } } } }).message.attachment.payload.text).toBe("Hi @jaydoe, here you go");
    const graph = fakeGraph();
    const http = (async (url: string, init?: RequestInit) =>
      String(url).includes("?fields=name") ? new Response(JSON.stringify({ error: { message: "No profile", code: 100 } }), { status: 400 }) : graph.http(url, init)) as typeof fetch;
    expect(await answerMessage({ ...deps(fakeSql({ rule: dmRule }), graph), http }, "1784", dm)).toBe("sent");
    expect((graph.calls[0].body as { message: { attachment: { payload: { text: string } } } }).message.attachment.payload.text).toBe("Hi there, here you go");
  });

  it("answers a story reply and a story mention by the automations set up for each", async () => {
    const reply = fakeSql({ rule: dmRule });
    expect(await answerMessage(deps(reply, fakeGraph()), "1784", storyReply)).toBe("sent");
    expect(reply.asked).toEqual(["story_reply"]);
    expect(reply.writes.find((w) => w.query.includes("INSERT INTO public.automation_runs"))!.params.slice(3, 8)).toEqual(["mid2", null, "fan", "jay", "love this, guide?"]);
    // A mention has no text: the automation for it has no keywords, so it answers every one.
    const mention = fakeSql({ rule: { ...dmRule, keywords: [] } });
    const graph = fakeGraph();
    expect(await answerMessage(deps(mention, graph), "1784", storyMention)).toBe("sent");
    expect(mention.asked).toEqual(["story_mention"]);
    expect(mention.writes.find((w) => w.query.includes("INSERT INTO public.automation_runs"))!.params.slice(3, 8)).toEqual(["mid3", null, "fan", "jay", ""]);
    expect((graph.calls.at(-1)!.body as { recipient: unknown }).recipient).toEqual({ id: "fan" });
  });

  it("with steps, the first DM carries the tap button and the run waits, as it does for a comment", async () => {
    const db = fakeSql({ rule: { ...dmRule, collect_email: true } });
    const graph = fakeGraph();
    expect(await answerMessage(deps(db, graph), "1784", dm)).toBe("sent");
    const sent = graph.calls.at(-1)!.body as { recipient: unknown; message: { attachment: { payload: { buttons: unknown[] } } } };
    expect(sent.recipient).toEqual({ id: "fan" });
    expect(sent.message.attachment.payload.buttons).toEqual([{ type: "postback", title: "Send it to me", payload: "flow:run1" }]);
    expect(db.writes.find((w) => w.query.includes("UPDATE public.automation_runs SET status"))!.query).toContain("stage = CASE WHEN $2 = 'sent' THEN 'opened' END");
  });

  it("starts nothing for a DM without the keyword, the account's own messages, or a message that isn't one", async () => {
    const graph = fakeGraph();
    expect(await answerMessage(deps(fakeSql({ rule: dmRule }), graph), "1784", from({ mid: "m", text: "how are you?" }))).toBe("no match");
    expect(await answerMessage(deps(fakeSql({ rule: dmRule }), graph), "1784", { ...dm, sender: { id: "1784" }, recipient: { id: "fan" } })).toBe("own message");
    const echo = fakeSql({ rule: dmRule });
    expect(await answerMessage(deps(echo, graph), "1784", from({ mid: "m", text: "guide", is_echo: true }))).toBe("not a trigger");
    expect(await answerMessage(deps(echo, graph), "1784", from(undefined, { postback: { mid: "m", title: "Send it to me", payload: "flow:x" } }))).toBe("not a trigger");
    expect(echo.asked).toEqual([]);
    expect(graph.calls).toHaveLength(0);
  });

  it("DMs each person once, and never twice for one message", async () => {
    const graph = fakeGraph();
    expect(await answerMessage(deps(fakeSql({ rule: dmRule, alreadySent: 1, contact: { username: "jay", name: null } }), graph), "1784", dm)).toBe("skipped");
    expect(await answerMessage(deps(fakeSql({ rule: dmRule, claimed: false, contact: { username: "jay", name: null } }), graph), "1784", dm)).toBe("already handled");
    expect(graph.calls).toHaveLength(0);
  });

  it("set to answer every time, it still stops at five DMs to one person in an hour, so two auto-repliers can't keep each other going", async () => {
    const everyTime = { ...dmRule, repeat_mode: "every_comment" };
    const known = { username: "jay", name: null };
    const graph = fakeGraph();
    // Four in the last hour: the fifth goes.
    const under = fakeSql({ rule: everyTime, alreadySent: 4, contact: known });
    expect(await answerMessage(deps(under, graph), "1784", dm)).toBe("sent");
    // Five: this one is skipped, with the reason in the activity.
    const over = fakeSql({ rule: everyTime, alreadySent: 5, contact: known });
    expect(await answerMessage(deps(over, graph), "1784", dm)).toBe("skipped");
    expect(over.writes.find((w) => w.query.includes("INSERT INTO public.automation_runs"))!.params[8]).toBe("Already sent this person the DM 5 times in the last hour");
    expect(graph.calls).toHaveLength(1);
    // A comment automation set to every comment is not held back: each comment gets its one DM.
    const comments = fakeSql({ rule: { repeat_mode: "every_comment" }, alreadySent: 9 });
    expect(await answerComment(deps(comments, fakeGraph()), "1784", comment)).toBe("sent");
  });

  it("answers a Facebook Page DM through the Page, by name", async () => {
    const db = fakeSql({ platform: "facebook", rule: dmRule, contact: { username: null, name: "Jay Doe" } });
    const graph = fakeGraph();
    expect(await answerMessage(deps(db, graph), "page1", from({ mid: "fb1", text: "GUIDE" }, { recipient: { id: "page1" } }), "facebook")).toBe("sent");
    expect(graph.calls[0].url).toBe("https://graph.facebook.com/v25.0/me/messages");
    const sent = graph.calls[0].body as { recipient: unknown; message: { attachment: { payload: { text: string } } } };
    expect(sent.recipient).toEqual({ id: "fan" });
    expect(sent.message.attachment.payload.text).toBe("Hi Jay Doe, here you go");
  });

  it("is logged and left, never thrown, when something breaks on the way", async () => {
    const db = fakeSql({ rule: dmRule });
    const logs: string[] = [];
    const sql = (async (query: string, params: unknown[]) => {
      if (query.includes("FROM public.comment_automations")) throw new Error("database is away");
      return db.sql(query, params);
    }) as Sql;
    expect(await answerMessage({ ...deps(db, fakeGraph()), sql, log: (message) => logs.push(message) }, "1784", dm)).toBe("failed");
    expect(logs).toEqual(["inbox message trigger failed"]);
  });

  describe("in the sweep", () => {
    const event = (payload: MessagingEvent) => ({ id: 31, platform: "instagram", entry_id: "1784", field: "messages", payload });
    const sweep = (db: ReturnType<typeof fakeSql>, graph: ReturnType<typeof fakeGraph>, payload: MessagingEvent, waiting?: Record<string, unknown>) => {
      const sql = (async (query: string, params: unknown[]) => {
        if (query.includes("claim_inbox_events")) return [event(payload)];
        // The steps look for a run this person was left waiting on.
        if (query.includes("FROM public.automation_runs r JOIN public.comment_automations c")) return waiting ? [waiting] : [];
        return db.sql(query, params);
      }) as Sql;
      return runInboxSweep({ ...deps(db, graph), sql });
    };

    it("a first-seen message that no step was waiting for starts its automation", async () => {
      const db = fakeSql({ rule: dmRule });
      const graph = fakeGraph();
      expect(await sweep(db, graph, dm)).toBe(1);
      expect(db.asked).toEqual(["dm"]);
      expect(graph.calls.at(-1)!.url).toBe("https://graph.instagram.com/v25.0/me/messages");
      // Their message is in the inbox too.
      expect(db.writes.filter((w) => w.query.includes("INSERT INTO public.messages")).map((w) => w.params[2])).toEqual(["in", "out"]);
    });

    it("a reply a step was waiting for stays with that step, keyword or not", async () => {
      const db = fakeSql({ rule: dmRule });
      const graph = fakeGraph();
      // Asked for their email three times already: the step answers nothing more, and the DM automation stays out of it.
      const waiting = { id: "run9", automation_id: "auto1", workspace_id: "w1", commenter_username: "jay", stage: "email", followed_at: null, email_at: null, follow_asks: 0, email_asks: 3, dm_buttons: [], require_follow: false, collect_email: true };
      expect(await sweep(db, graph, dm, waiting)).toBe(1);
      expect(db.asked).toEqual([]);
      expect(graph.calls).toHaveLength(0);
    });

    it("a message seen before (Meta delivered it twice) starts nothing", async () => {
      const db = fakeSql({ rule: dmRule });
      const graph = fakeGraph();
      const seen = (async (query: string, params: unknown[]) =>
        query.includes("claim_inbox_events") ? [event(dm)] : query.includes("INSERT INTO public.messages") ? [] : db.sql(query, params)) as Sql;
      expect(await runInboxSweep({ ...deps(db, graph), sql: seen })).toBe(1);
      expect(db.asked).toEqual([]);
      expect(graph.calls).toHaveLength(0);
    });
  });
});
