// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { AgentCaller, Caller, Sql } from "./access";
import { answerSignupSource, askSignupSource } from "./signup-source";
import { SIGNUP_ASKS, SIGNUP_DETAIL_MAX, SIGNUP_QUESTION_DAYS, SIGNUP_SOURCES, heardFrom } from "./signup-sources";
import { flushReports, setErrorReporter } from "./telemetry";

const person: Caller = { userId: "22222222-2222-4222-8222-222222222222", displayName: "Ada", entryPoint: "ui" };
const key: AgentCaller = { kind: "key", credentialId: "k", workspaceId: "w", actorId: "a", mode: "live", displayName: "Key", entryPoint: "api" };

// A database that saves the first answer and turns a second one away, as the real one does.
function database(alreadyAnswered = false) {
  const calls: Array<{ query: string; params: unknown[] }> = [];
  const sql = (async (query: string, params: unknown[]) => {
    calls.push({ query, params });
    return alreadyAnswered ? [] : [{ workspace_id: "w1" }];
  }) as Sql;
  return { sql, calls };
}

async function events(run: () => Promise<unknown>) {
  const sent: Array<{ event: string; properties: Record<string, unknown>; distinctId?: string }> = [];
  setErrorReporter({ captureException: async () => undefined, capture: async (event, properties, distinctId) => void sent.push({ event, properties: properties ?? {}, distinctId }) });
  await run();
  await flushReports();
  setErrorReporter(null);
  return sent;
}

describe("how did you hear about Post Social", () => {
  it("lists the social channels, a friend, Google, ChatGPT, Claude and other AI apps, and ends with Other", () => {
    expect(SIGNUP_SOURCES.map((s) => s.label)).toEqual([
      "TikTok", "Instagram", "YouTube", "X", "LinkedIn", "Facebook", "Threads", "Bluesky",
      "A friend or colleague", "Google", "ChatGPT", "Claude", "Another AI app", "Other",
    ]);
    expect(SIGNUP_SOURCES.at(-1)).toEqual({ id: "other", label: "Other" });
    expect(new Set(SIGNUP_SOURCES.map((s) => s.id)).size).toBe(SIGNUP_SOURCES.length);
    // Every id fits what the table accepts.
    for (const { id } of SIGNUP_SOURCES) expect(id).toMatch(/^[a-z][a-z0-9_]{0,29}$/);
  });

  it("has two choices that ask for more: Other says where, Another AI app says which one", () => {
    expect(Object.keys(SIGNUP_ASKS).sort()).toEqual(["other", "other_ai"]);
    // Each is a choice on the list, and the table lets those two carry typed text.
    for (const id of Object.keys(SIGNUP_ASKS)) expect(SIGNUP_SOURCES.some((s) => s.id === id)).toBe(true);
    expect(SIGNUP_ASKS.other_ai).toEqual({ field: "Which AI app?", hint: "Which one?" });
    expect(SIGNUP_ASKS.other).toEqual({ field: "Where did you hear about Post Social?", hint: "Where?" });
  });

  it("asks someone who made their own workspace in the last 30 days and hasn't answered", () => {
    expect(SIGNUP_QUESTION_DAYS).toBe(30);
    expect(askSignupSource("$2::uuid")).toContain("w.created_by = $2::uuid AND w.created_at > now() - interval '30 days'");
    expect(askSignupSource("$2::uuid")).toContain("NOT EXISTS (SELECT 1 FROM public.signup_sources s WHERE s.user_id = $2::uuid)");
  });

  it("saves the choice for the signed-in person, once, and counts it", async () => {
    const { sql, calls } = database();
    const sent = await events(async () => expect(await answerSignupSource(sql, person, { source: "tiktok", detail: "ignored unless the choice asks", user_id: "someone-else" })).toEqual({ saved: true }));
    expect(calls).toHaveLength(1);
    expect(calls[0].params).toEqual([person.userId, "tiktok", null]);
    expect(calls[0].query).toContain("ON CONFLICT (user_id) DO NOTHING");
    // Counted as an event, and kept on the person so any chart can be split by it.
    expect(sent).toEqual([{ event: "signup_source", properties: { source: "tiktok", workspace_id: "w1", $set_once: { signup_source: "tiktok" } }, distinctId: person.userId }]);
  });

  it("keeps what was typed for Other, tidied and cut to length, and never sends it to analytics", async () => {
    const { sql, calls } = database();
    const sent = await events(() => answerSignupSource(sql, person, { source: "other", detail: `  a   podcast\n${"x".repeat(400)}` }));
    const saved = calls[0].params[2] as string;
    expect(saved.startsWith("a podcast x")).toBe(true);
    expect(saved).toHaveLength(SIGNUP_DETAIL_MAX);
    expect(JSON.stringify(sent)).not.toContain("podcast");
  });

  it("keeps which AI app was typed for Another AI app, and never sends it to analytics", async () => {
    const { sql, calls } = database();
    const sent = await events(() => answerSignupSource(sql, person, { source: "other_ai", detail: "  Perplexity \n" }));
    expect(calls[0].params).toEqual([person.userId, "other_ai", "Perplexity"]);
    expect(sent).toEqual([{ event: "signup_source", properties: { source: "other_ai", workspace_id: "w1", $set_once: { signup_source: "other_ai" } }, distinctId: person.userId }]);
    expect(JSON.stringify(sent)).not.toContain("Perplexity");
  });

  it("still takes Another AI app with no app named, as a page opened before it asked sends it", async () => {
    for (const detail of [undefined, null, "", "   \n ", 7, ["Perplexity"]]) {
      const { sql, calls } = database();
      expect(await answerSignupSource(sql, person, { source: "other_ai", detail })).toEqual({ saved: true });
      expect(calls[0].params).toEqual([person.userId, "other_ai", null]);
    }
  });

  it("makes Other say where: nothing typed is refused before touching the database", async () => {
    const { sql, calls } = database();
    for (const detail of [undefined, null, "", "   \n ", 7, ["a podcast"]]) await expect(answerSignupSource(sql, person, { source: "other", detail })).rejects.toMatchObject({ status: 400, message: "Tell us where you heard about Post Social." });
    expect(calls).toHaveLength(0);
  });

  it("records a skip so the question doesn't come back, without counting it as an answer", async () => {
    const { sql, calls } = database();
    const sent = await events(() => answerSignupSource(sql, person, { source: "skipped", detail: "typed anyway" }));
    expect(calls[0].params).toEqual([person.userId, "skipped", null]);
    expect(sent).toEqual([]);
  });

  it("lets the first answer stand: a second one changes nothing and isn't counted", async () => {
    const { sql } = database(true);
    const sent = await events(async () => expect(await answerSignupSource(sql, person, { source: "youtube" })).toEqual({ saved: true }));
    expect(sent).toEqual([]);
  });

  it("refuses anything that isn't one of the choices, before touching the database", async () => {
    const { sql, calls } = database();
    for (const source of [undefined, null, "", "TikTok", "reddit", "ai_agent", "other'; DROP TABLE posts; --", 7, ["tiktok"]]) await expect(answerSignupSource(sql, person, { source })).rejects.toMatchObject({ status: 400 });
    expect(calls).toHaveLength(0);
  });

  it("is for people in the web app, not keys or signed-in apps", async () => {
    const { sql, calls } = database();
    await expect(answerSignupSource(sql, key, { source: "tiktok" })).rejects.toMatchObject({ status: 403 });
    expect(calls).toHaveLength(0);
  });
});

describe("an answer in words, for our own overview", () => {
  it("names the choice, gives what was typed for Other and which AI app, and says nothing for a skip", () => {
    expect(heardFrom("tiktok", null)).toBe("TikTok");
    expect(heardFrom("other_ai", "Perplexity")).toBe("Another AI app: Perplexity");
    // An answer from before Another AI app asked which one.
    expect(heardFrom("other_ai", null)).toBe("Another AI app");
    expect(heardFrom("other", "a podcast")).toBe("a podcast");
    expect(heardFrom("other", null)).toBe("Other");
    expect(heardFrom("skipped", null)).toBeNull();
    expect(heardFrom(null, null)).toBeNull();
    // A choice that has since left the list.
    expect(heardFrom("myspace", null)).toBeNull();
  });
});
