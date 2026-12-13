import { describe, expect, it } from "vitest";
import type { Sql } from "../../../backend/lib/access";
import { emailIn, flowPayload, runFromPayload } from "../../../backend/lib/inbox/flow";
import { continueFlow, openingMessage } from "./flow";
import type { InboxDeps } from "./runner";

const RUN = "0a1b2c3d-1111-4222-8333-444455556666";
const account = { id: "acc", workspace_id: "w1", platform: "instagram", display_name: "Maker", external_account_id: "app-scoped", webhook_id: "1784" };

type Run = Record<string, unknown> & { stage: string | null; follow_asks: number; email_asks: number };

// A stand-in database holding one run and one contact, changed by the same statements the
// worker sends, so a step claimed once can't be claimed again.
function fakeDb(rule: Record<string, unknown> = {}, start: Partial<Run> = {}, platform = "instagram") {
  const run: Run = {
    id: RUN, automation_id: "auto1", workspace_id: "w1", commenter_username: "jay", stage: "opened", followed_at: null, email_at: null, follow_asks: 0, email_asks: 0,
    dm_user_id: null, tapped_at: null, completed_at: null, reason: null,
    dm_buttons: [{ label: "Get it", url: "https://example.com/g" }],
    require_follow: false, collect_email: false, opening_button: null, follow_message: null, follow_button: null, email_prompt: null, email_retry_message: null, reward_message: null,
    ...rule, ...start,
  };
  const contact: { email: string | null } = { email: null };
  const links: unknown[][] = [];
  const sql = (async (query: string, params: unknown[]) => {
    if (query.includes("FROM public.connected_accounts a LEFT JOIN public.inbox_accounts")) return [{ ...account, platform }];
    if (query.includes("FROM public.automation_runs r JOIN public.comment_automations c")) {
      if (query.includes("WHERE r.id = $1")) return params[0] === RUN ? [{ ...run }] : [];
      return ["opened", "follow", "email"].includes(String(run.stage)) && (run.dm_user_id ?? "fan") === params[1] ? [{ ...run }] : [];
    }
    if (query.includes("SET dm_user_id")) { run.dm_user_id = params[1]; run.tapped_at ??= "now"; return []; }
    if (query.includes("UPDATE public.contacts SET email")) { contact.email = String(params[2]); return []; }
    if (query.includes("SELECT email FROM public.contacts")) return [contact];
    if (query.includes("SET email_at = now()")) { run.email_at ??= "now"; return []; }
    if (query.includes("SET followed_at = now()")) { run.followed_at = "now"; return []; }
    if (query.includes("SET email_asks = email_asks + 1")) {
      if (run.email_asks !== params[1]) return [];
      run.email_asks++;
      return [{ id: RUN }];
    }
    if (query.includes("SET stage = 'follow'")) {
      if (run.stage !== params[1] || run.follow_asks !== params[2]) return [];
      run.stage = "follow"; run.follow_asks++;
      return [{ id: RUN }];
    }
    if (query.includes("SET stage = 'email'")) {
      if (run.stage !== params[1]) return [];
      run.stage = "email"; run.email_asks = 1;
      return [{ id: RUN }];
    }
    if (query.includes("SET stage = 'done'")) {
      if (run.stage !== params[1]) return [];
      run.stage = "done"; run.completed_at = "now";
      return [{ id: RUN }];
    }
    // A refused send puts the run back on the step it was on.
    if (query.includes("SET stage = $2, reason = $3")) {
      run.stage = String(params[1]); run.reason = params[2];
      if (query.includes("follow_asks - 1")) run.follow_asks = Math.max(run.follow_asks - 1, 0);
      if (query.includes("completed_at = NULL")) run.completed_at = null;
      return [];
    }
    if (query.includes("INSERT INTO public.tracked_links")) { links.push(params); return []; }
    if (query.includes("INSERT INTO public.contacts")) return [{ id: "ct1" }];
    if (query.includes("INSERT INTO public.conversations")) return [{ id: "cv1" }];
    if (query.includes("INSERT INTO public.messages")) return [{ id: "m1" }];
    return [];
  }) as Sql;
  return { sql, run, contact, links };
}

// Instagram: answers the follow check from `following`, and records every message sent.
function fakeGraph(opts: { following?: Array<boolean | null>; refuse?: boolean } = {}) {
  const following = [...(opts.following ?? [])];
  const sent: Array<{ recipient: unknown; message: any }> = []; // eslint-disable-line @typescript-eslint/no-explicit-any
  const checks: string[] = [];
  const http = (async (url: string, init: RequestInit = {}) => {
    if (String(url).includes("is_user_follow_business")) {
      checks.push(String(url));
      const answer = following.length ? following.shift() : true;
      return answer === null ? new Response(JSON.stringify({ error: { message: "No consent" } }), { status: 400 }) : new Response(JSON.stringify({ is_user_follow_business: answer }));
    }
    if (opts.refuse) return new Response(JSON.stringify({ error: { message: "Outside the allowed window" } }), { status: 400 });
    sent.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ message_id: `m${sent.length}` }));
  }) as typeof fetch;
  return { http, sent, checks };
}

const deps = (db: ReturnType<typeof fakeDb>, graph: ReturnType<typeof fakeGraph>): InboxDeps => ({ sql: db.sql, http: graph.http, setting: () => "", token: async () => "tok", linkBase: "https://www.postsocial.xyz" });
const tap = (payload = flowPayload(RUN)) => ({ sender: { id: "fan" }, recipient: { id: "1784" }, postback: { mid: "pb", title: "Send it to me", payload } });
const reply = (text: string) => ({ sender: { id: "fan" }, recipient: { id: "1784" }, message: { mid: `in-${text}`, text } });
const buttons = (message: any) => message.attachment.payload.buttons; // eslint-disable-line @typescript-eslint/no-explicit-any

describe("the words a step reads", () => {
  it("finds an email address inside a reply", () => {
    expect(emailIn("sure, it's Jay.Doe+ig@Example.co.uk!")).toBe("jay.doe+ig@example.co.uk");
    expect(emailIn("jay@example")).toBeNull();
    expect(emailIn("no thanks")).toBeNull();
    expect(emailIn("a..b@example.com")).toBeNull();
    expect(emailIn(null)).toBeNull();
  });

  it("reads a run from a button's value, and nothing else", () => {
    expect(runFromPayload(flowPayload(RUN))).toBe(RUN);
    expect(runFromPayload("flow:1; DROP TABLE")).toBeNull();
    expect(runFromPayload(undefined)).toBeNull();
  });

  it("puts one tap button on the first DM", () => {
    expect(buttons(openingMessage({ opening_button: "Yes please" }, RUN, "Hi"))).toEqual([{ type: "postback", title: "Yes please", payload: `flow:${RUN}` }]);
    expect(buttons(openingMessage({}, RUN, "Hi"))[0].title).toBe("Send it to me");
  });
});

describe("steps after the first DM", () => {
  it("asks to follow, checks again on the next tap, then asks for the email and sends the reward", async () => {
    const db = fakeDb({ require_follow: true, collect_email: true, reward_message: "Here it is {username}" });
    const graph = fakeGraph({ following: [false, true] });
    const d = deps(db, graph);

    expect(await continueFlow(d, "1784", tap())).toBe("asked to follow");
    expect(graph.sent[0].recipient).toEqual({ id: "fan" });
    expect(graph.sent[0].message.attachment.payload.text).toBe("Follow this account first, then tap the button and I'll send it over.");
    expect(buttons(graph.sent[0].message)).toEqual([{ type: "postback", title: "I'm following", payload: `flow:${RUN}` }]);
    expect(db.run).toMatchObject({ stage: "follow", dm_user_id: "fan", followed_at: null });

    expect(await continueFlow(d, "1784", tap())).toBe("asked for email");
    expect(graph.sent[1].message.text).toContain("What's the best email for you?");
    expect(db.run).toMatchObject({ stage: "email", followed_at: "now", email_asks: 1 });

    // Not an address: asked again. Then the address is saved on the contact and the reward goes.
    expect(await continueFlow(d, "1784", reply("what for?"))).toBe("email retry");
    expect(graph.sent[2].message.text).toBe("That doesn't look like an email address. Could you send it again?");
    expect(await continueFlow(d, "1784", reply("ok: Jay@Example.com"))).toBe("rewarded");
    expect(db.contact.email).toBe("jay@example.com");
    expect(graph.sent[3].message.attachment.payload.text).toBe("Here it is @jay");
    expect(buttons(graph.sent[3].message)[0]).toMatchObject({ type: "web_url", title: "Get it" });
    expect(buttons(graph.sent[3].message)[0].url).toMatch(/^https:\/\/www\.postsocial\.xyz\/l\/[A-Za-z0-9]{10}$/);
    expect(db.links[0].slice(1)).toEqual(["w1", "auto1", RUN, "https://example.com/g"]);
    expect(db.run).toMatchObject({ stage: "done", email_at: "now", completed_at: "now" });
    // The follow check ran twice, and never again once the email step was reached.
    expect(graph.checks).toHaveLength(2);

    // Finished: more taps and replies send nothing.
    expect(await continueFlow(d, "1784", tap())).toBe("done");
    expect(await continueFlow(d, "1784", reply("thanks!"))).toBe("no run");
    expect(graph.sent).toHaveLength(4);
  });

  it("takes a typed reply to the first DM as the tap, and keeps an address sent before it was asked for", async () => {
    const db = fakeDb({ collect_email: true });
    const graph = fakeGraph();
    expect(await continueFlow(deps(db, graph), "1784", reply("yes! jay@example.com"))).toBe("rewarded");
    expect(db.contact.email).toBe("jay@example.com");
    expect(graph.sent).toHaveLength(1);
    expect(graph.sent[0].message.attachment.payload.text).toBe("Here you go.");
  });

  it("doesn't ask for an email the contact already has", async () => {
    const db = fakeDb({ collect_email: true });
    db.contact.email = "known@example.com";
    const graph = fakeGraph();
    expect(await continueFlow(deps(db, graph), "1784", tap())).toBe("rewarded");
    expect(db.run.email_at).toBe("now");
  });

  it("when Instagram won't say whether they follow: asks once, then lets them through", async () => {
    const db = fakeDb({ require_follow: true });
    const graph = fakeGraph({ following: [null, null] });
    const d = deps(db, graph);
    expect(await continueFlow(d, "1784", tap())).toBe("asked to follow");
    expect(await continueFlow(d, "1784", tap())).toBe("rewarded");
    expect(db.run.followed_at).toBeNull();
  });

  it("stops asking a person who never follows, and stops retrying a person who never sends an address", async () => {
    const never = fakeDb({ require_follow: true }, { stage: "follow", follow_asks: 5 });
    const graph = fakeGraph({ following: [false] });
    expect(await continueFlow(deps(never, graph), "1784", tap())).toBe("follow gave up");
    const silent = fakeDb({ collect_email: true }, { stage: "email", email_asks: 3, dm_user_id: "fan" });
    expect(await continueFlow(deps(silent, graph), "1784", reply("nope"))).toBe("email gave up");
    expect(await continueFlow(deps(silent, graph), "1784", tap())).toBe("waiting for email");
    expect(graph.sent).toHaveLength(0);
  });

  it("sends a step once when Meta delivers the tap twice at the same moment", async () => {
    const db = fakeDb({ collect_email: true });
    const graph = fakeGraph();
    const d = deps(db, graph);
    const results = await Promise.all([continueFlow(d, "1784", tap()), continueFlow(d, "1784", tap())]);
    expect(results.sort()).toEqual(["already handled", "asked for email"]);
    expect(graph.sent).toHaveLength(1);
  });

  it("puts the run back when Meta refuses the message, so the next tap tries again", async () => {
    const db = fakeDb({});
    expect(await continueFlow(deps(db, fakeGraph({ refuse: true })), "1784", tap())).toBe("failed");
    expect(db.run).toMatchObject({ stage: "opened", completed_at: null, reason: "Outside the allowed window" });
    expect(await continueFlow(deps(db, fakeGraph()), "1784", tap())).toBe("rewarded");
  });

  it("ignores the account's own messages, strangers' taps and taps for another account's run", async () => {
    const db = fakeDb({ collect_email: true });
    const graph = fakeGraph();
    const d = deps(db, graph);
    expect(await continueFlow(d, "1784", { sender: { id: "1784" }, recipient: { id: "fan" }, message: { mid: "e", text: "hi", is_echo: true } })).toBe("not from a person");
    expect(await continueFlow(d, "1784", tap("flow:99999999-1111-4222-8333-444455556666"))).toBe("no run");
    expect(await continueFlow(d, "1784", tap("something else"))).toBe("no run");
    expect(await continueFlow(d, "1784", { sender: { id: "stranger" }, recipient: { id: "1784" }, message: { mid: "s", text: "hello" } })).toBe("no run");
    expect(graph.sent).toHaveLength(0);
  });

  it("skips the follow check on a Facebook Page, where there is none", async () => {
    const db = fakeDb({ require_follow: true }, {}, "facebook");
    const graph = fakeGraph();
    expect(await continueFlow(deps(db, graph), "page1", tap(), "facebook")).toBe("rewarded");
    expect(graph.checks).toHaveLength(0);
  });
});
