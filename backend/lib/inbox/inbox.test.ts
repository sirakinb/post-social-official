import { describe, expect, it } from "vitest";
import { ApiError } from "../access";
import { cleanButtons, inboxOn, inboxSwitch } from "./automations";
import { automationMatches, keywordMatches, personalize, pickAutomation, pickVariation, type AutomationRule } from "./match";
import { eventsIn, signatureValid, verifyWebhook } from "./webhooks";

const rule = (r: Partial<AutomationRule>): AutomationRule => ({ id: "a", platform_post_id: null, keywords: [], match_mode: "word", exclude_keywords: [], created_at: "2026-11-01T00:00:00Z", ...r });

describe("keyword matching", () => {
  it("whole word ignores case and punctuation but not longer words", () => {
    expect(keywordMatches("Send me the GUIDE!", "guide", "word")).toBe(true);
    expect(keywordMatches("guide 🙏", "Guide", "word")).toBe(true);
    expect(keywordMatches("guidebook please", "guide", "word")).toBe(false);
    expect(keywordMatches("free guide now", "free guide", "word")).toBe(true);
  });

  it("contains matches inside words; exact needs the whole comment", () => {
    expect(keywordMatches("guidebook", "guide", "contains")).toBe(true);
    expect(keywordMatches("Guide!", "guide", "exact")).toBe(true);
    expect(keywordMatches("the guide", "guide", "exact")).toBe(false);
  });

  it("excluded words win, and no keywords means any comment", () => {
    expect(automationMatches(rule({ keywords: ["guide"], exclude_keywords: ["stop"] }), { text: "guide stop", postId: "p" })).toBe(false);
    expect(automationMatches(rule({}), { text: "love this", postId: "p" })).toBe(true);
    expect(automationMatches(rule({ platform_post_id: "p2" }), { text: "love this", postId: "p" })).toBe(false);
  });

  it("a post's own automation wins over an every-post one, then the newest", () => {
    const all = rule({ id: "all", keywords: ["guide"], created_at: "2026-11-02T00:00:00Z" });
    const post = rule({ id: "post", platform_post_id: "p", keywords: ["guide"] });
    expect(pickAutomation([all, post], { text: "guide", postId: "p" })?.id).toBe("post");
    expect(pickAutomation([all, post], { text: "guide", postId: "other" })?.id).toBe("all");
    expect(pickAutomation([all], { text: "nope", postId: "p" })).toBeNull();
  });

  it("variations and {username}", () => {
    expect(pickVariation("a", ["b", " "], () => 0.99)).toBe("b");
    expect(personalize("Hi {username}!", "jay")).toBe("Hi @jay!");
    expect(personalize("Hi {username}!", null)).toBe("Hi there!");
  });
});

describe("automation settings", () => {
  it("is switched on per workspace or for all", () => {
    const on = inboxSwitch((name) => (name === "INBOX_WORKSPACES" ? "AB-1, cd-2" : undefined));
    expect(inboxOn(on, "ab-1")).toBe(true);
    expect(inboxOn(on, "zz")).toBe(false);
    expect(inboxOn(inboxSwitch(() => "all"), "zz")).toBe(true);
    expect(inboxOn(inboxSwitch(() => { throw new Error("unset"); }), "ab-1")).toBe(false);
  });

  it("buttons need a label and a web address, up to 3", () => {
    expect(cleanButtons([{ label: " Get it ", url: "example.com/guide" }])).toEqual([{ label: "Get it", url: "https://example.com/guide" }]);
    expect(() => cleanButtons([{ label: "x", url: "javascript:alert(1)" }])).toThrow(ApiError);
    expect(() => cleanButtons([{ label: "", url: "https://a.co" }])).toThrow(/label/);
    expect(() => cleanButtons(Array(4).fill({ label: "a", url: "https://a.co" }))).toThrow(/up to 3/);
  });
});

describe("Meta webhooks", () => {
  it("answers the address check only with our token", () => {
    const params = new URLSearchParams({ "hub.mode": "subscribe", "hub.verify_token": "t", "hub.challenge": "123" });
    expect(verifyWebhook(params, "t")).toBe("123");
    expect(verifyWebhook(params, "other")).toBeNull();
    expect(verifyWebhook(params, null)).toBeNull();
  });

  it("accepts a delivery signed with any of our app secrets, nothing else", async () => {
    const body = '{"object":"instagram"}';
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("s2"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const sig = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)))].map((b) => b.toString(16).padStart(2, "0")).join("");
    expect(await signatureValid(body, `sha256=${sig}`, ["s1", "s2"])).toBe(true);
    expect(await signatureValid(`${body} `, `sha256=${sig}`, ["s1", "s2"])).toBe(false);
    expect(await signatureValid(body, null, ["s2"])).toBe(false);
  });

  it("stores one event per comment change and per message", () => {
    const events = eventsIn({
      object: "instagram",
      entry: [{ id: "178", changes: [{ field: "comments", value: { id: "c1", text: "guide" } }], messaging: [{ message: { text: "hi" } }] }],
    });
    expect(events.map((e) => [e.entryId, e.field])).toEqual([["178", "comments"], ["178", "messages"]]);
    expect(eventsIn({ object: "user", entry: [] })).toEqual([]);
    expect(eventsIn({ app_id: "1", topic: "moderate", target_id: "t77", values: { field: "replies", value: { id: "r1", text: "guide" } } })).toEqual([
      { platform: "threads", entryId: "t77", field: "replies", payload: { id: "r1", text: "guide" } },
    ]);
    const reply = { id: "r2", text: "AGENTS", root_post: { id: "post9", owner_id: "owner1" } };
    expect(eventsIn({ app_id: "1", target_id: "post9", values: { field: "replies", value: reply } })[0].entryId).toBe("owner1");
  });
});

describe("inbox replies (service)", async () => {
  const { sendMessage, dmCommenter, updateContact, deleteComment, setConversationStatus } = await import("./inbox");
  const agent = { kind: "key" as const, credentialId: "k", workspaceId: "w1", actorId: "act", mode: "live" as const, displayName: "Claude", entryPoint: "mcp" as const };
  const on = { all: false, workspaces: ["w1"] };
  const db = (rows: Record<string, unknown>[]) => {
    const writes: string[] = [];
    const sql = (async (query: string) => {
      if (query.includes("INSERT INTO public.inbox_outbox")) return (writes.push(query), [{ id: "o1", status: "queued" }]);
      if (query.includes("count(*)::int AS n FROM public.inbox_outbox")) return [{ n: 0 }];
      if (query.includes("UPDATE public.contacts")) return (writes.push(query), [{ id: "ct1" }]);
      return rows;
    }) as never;
    return { sql, writes };
  };
  const id = "11111111-1111-4111-8111-111111111111";

  it("queues a DM reply only inside Instagram's 24-hour window", async () => {
    const open = db([{ workspace_id: "w1", connected_account_id: "acc", can_reply: true }]);
    await sendMessage({ sql: open.sql, inbox: on }, agent, { conversation_id: id, text: "On it" });
    expect(open.writes).toHaveLength(1);
    const closed = db([{ workspace_id: "w1", connected_account_id: "acc", can_reply: false }]);
    await expect(sendMessage({ sql: closed.sql, inbox: on }, agent, { conversation_id: id, text: "On it" })).rejects.toThrow(/24 hours/);
    expect(closed.writes).toHaveLength(0);
  });

  it("allows one DM per comment, within 7 days", async () => {
    const recent = new Date().toISOString();
    await expect(dmCommenter({ sql: db([{ workspace_id: "w1", connected_account_id: "acc", dm_sent_at: recent, created_at: recent }]).sql, inbox: on }, agent, { comment_id: id, text: "hi" })).rejects.toThrow(/one per comment/);
    const old = new Date(Date.now() - 8 * 86_400_000).toISOString();
    await expect(dmCommenter({ sql: db([{ workspace_id: "w1", connected_account_id: "acc", dm_sent_at: null, created_at: old }]).sql, inbox: on }, agent, { comment_id: id, text: "hi" })).rejects.toThrow(/7 days/);
  });

  it("deletes Instagram and Facebook comments, not Threads replies", async () => {
    const recent = new Date().toISOString();
    const ig = db([{ workspace_id: "w1", connected_account_id: "acc", dm_sent_at: null, created_at: recent, hidden: false, platform: "instagram" }]);
    await deleteComment({ sql: ig.sql, inbox: on }, agent, { comment_id: id });
    expect(ig.writes[0]).toContain("INSERT INTO public.inbox_outbox");
    const threads = db([{ workspace_id: "w1", connected_account_id: "acc", dm_sent_at: null, created_at: recent, hidden: false, platform: "threads" }]);
    await expect(deleteComment({ sql: threads.sql, inbox: on }, agent, { comment_id: id })).rejects.toThrow(/Threads/);
    expect(threads.writes).toHaveLength(0);
  });

  it("YouTube comments are answered, hidden and removed by a person, never by an AI agent, and never DMed", async () => {
    const { hideComment, replyToComment, YOUTUBE_COMMENTS_PERSON_ONLY } = await import("./inbox");
    const recent = new Date().toISOString();
    const row = { workspace_id: "w1", connected_account_id: "acc", dm_sent_at: null, created_at: recent, hidden: false, platform: "youtube" };
    // The channel's owner, in the web app: each one is their own action.
    const person = { userId: "u1", displayName: "Aki", entryPoint: "ui" as const };
    const yt = db([row]);
    await replyToComment({ sql: yt.sql, inbox: on }, person, { comment_id: id, text: "Thanks" });
    await hideComment({ sql: yt.sql, inbox: on }, person, { comment_id: id });
    await hideComment({ sql: yt.sql, inbox: on }, person, { comment_id: id, hidden: false });
    await deleteComment({ sql: yt.sql, inbox: on }, person, { comment_id: id });
    expect(yt.writes).toHaveLength(4);
    // A key, a connected AI app, or a person's session used through the API: all refused (YouTube's rule for apps).
    for (const caller of [agent, { ...agent, kind: "grant" as const, entryPoint: "api" as const }, { ...person, entryPoint: "api" as const }]) {
      const refused = db([row]);
      await expect(replyToComment({ sql: refused.sql, inbox: on }, caller, { comment_id: id, text: "Thanks" })).rejects.toMatchObject({ status: 403, message: YOUTUBE_COMMENTS_PERSON_ONLY });
      await expect(hideComment({ sql: refused.sql, inbox: on }, caller, { comment_id: id })).rejects.toThrow(YOUTUBE_COMMENTS_PERSON_ONLY);
      await expect(hideComment({ sql: refused.sql, inbox: on }, caller, { comment_id: id, hidden: false })).rejects.toThrow(YOUTUBE_COMMENTS_PERSON_ONLY);
      await expect(deleteComment({ sql: refused.sql, inbox: on }, caller, { comment_id: id })).rejects.toThrow(YOUTUBE_COMMENTS_PERSON_ONLY);
      expect(refused.writes).toHaveLength(0);
    }
    // Other platforms are untouched: an agent still replies on Instagram as directed.
    const ig = db([{ ...row, platform: "instagram" }]);
    await replyToComment({ sql: ig.sql, inbox: on }, agent, { comment_id: id, text: "Thanks" });
    expect(ig.writes).toHaveLength(1);
    const dm = db([row]);
    await expect(dmCommenter({ sql: dm.sql, inbox: on }, agent, { comment_id: id, text: "hi" })).rejects.toThrow(/YouTube has no DMs/);
    await expect(dmCommenter({ sql: dm.sql, inbox: on }, person, { comment_id: id, text: "hi" })).rejects.toThrow(/YouTube has no DMs/);
    expect(dm.writes).toHaveLength(0);
  });

  it("archives a conversation, and rejects other statuses", async () => {
    const conv = db([{ workspace_id: "w1" }]);
    expect(await setConversationStatus({ sql: conv.sql, inbox: on }, agent, { conversation_id: id, status: "archived" })).toEqual({ conversation_id: id, status: "archived" });
    await expect(setConversationStatus({ sql: conv.sql, inbox: on }, agent, { conversation_id: id, status: "gone" })).rejects.toThrow(/open, done or archived/);
  });

  it("is off where the inbox isn't switched on, and checks contact fields", async () => {
    const open = db([{ workspace_id: "w1", connected_account_id: "acc", can_reply: true }]);
    await expect(sendMessage({ sql: open.sql, inbox: { all: false, workspaces: [] } }, agent, { conversation_id: id, text: "x" })).rejects.toThrow(/switched on/);
    const contact = db([{ workspace_id: "w1", email: null, tags: [], notes: null }]);
    await expect(updateContact({ sql: contact.sql, inbox: on }, agent, { contact_id: id, email: "nope" })).rejects.toThrow(/email/);
    await updateContact({ sql: contact.sql, inbox: on }, agent, { contact_id: id, email: "Jay@Example.com", tags: ["VIP", "vip", "lead"] });
    expect(contact.writes).toHaveLength(1);
  });
});

describe("inbox permissions at sign-in", async () => {
  const { scopesFor, facebookLoginConfig } = await import("../connections/platforms");
  const settings: Record<string, string> = { INBOX_WORKSPACES: "w1", META_LOGIN_CONFIG_ID: "basic", META_INBOX_LOGIN_CONFIG_ID: "inbox" };
  const setting = (name: string) => {
    if (!(name in settings)) throw new Error("unset");
    return settings[name];
  };

  it("asks for comment and message permissions only where the inbox is on", () => {
    expect(scopesFor("facebook", setting, "w1")).toEqual(expect.arrayContaining(["pages_messaging", "pages_manage_engagement", "pages_read_user_content", "pages_manage_metadata"]));
    expect(scopesFor("facebook", setting, "w2")).not.toContain("pages_messaging");
    expect(scopesFor("instagram", setting, "w1")).toContain("instagram_business_manage_messages");
    expect(facebookLoginConfig(setting, "w1")).toBe("inbox");
    expect(facebookLoginConfig(setting, "w2")).toBe("basic");
  });

  it("asks YouTube to manage the channel only in the workspaces named for it", () => {
    const manage = "https://www.googleapis.com/auth/youtube.force-ssl";
    expect(scopesFor("youtube", setting, "w1")).toEqual(["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"]);
    settings.YOUTUBE_FULL_WORKSPACES = "W1";
    expect(scopesFor("youtube", setting, "w1")).toContain(manage);
    expect(scopesFor("youtube", setting, "w2")).not.toContain(manage);
    expect(scopesFor("youtube", setting, null)).not.toContain(manage);
    settings.YOUTUBE_FULL_WORKSPACES = "all";
    expect(scopesFor("youtube", setting, "w2")).toContain(manage);
    delete settings.YOUTUBE_FULL_WORKSPACES;
  });
});
