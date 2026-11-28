import { describe, expect, it } from "vitest";
import { CHANGELOG } from "../../src/lib/changelog";
import type { Sql } from "./access";
import type { Email } from "./nudges";
import { composeUpdateEmail, runUpdateSweep, SEND_WINDOW_DAYS, UPDATE_EMAILS, updateEmailProblem, updatesToSend, type Recipient, type UpdateEmail } from "./update-emails";

const APP = "https://www.postsocial.xyz";
const UNSUBSCRIBE = "https://www.postsocial.xyz/email/unsubscribe?u=1&t=2";
const nia: Recipient = { user_id: "11111111-1111-4111-8111-111111111111", email: "nia@example.com", name: "Nia Test", workspace_id: "w1" };
const update: UpdateEmail = {
  id: "2026-12-05",
  sendAt: "2026-12-05T10:00:00-05:00",
  subject: "New in Post Social: a thing",
  preheader: "And another thing.",
  headline: "New in Post Social",
  intro: "Here's what shipped this week:",
  items: [
    { title: "A thing", line: "It does <b>this</b> & that." },
    { title: "Another thing", line: "It does the other." },
  ],
};
const at = (iso: string) => Date.parse(iso);

describe("the what's-new emails we've written", () => {
  it("are well formed, with ids used once", () => {
    for (const email of UPDATE_EMAILS) expect([email.id, updateEmailProblem(email)]).toEqual([email.id, null]);
    expect(new Set(UPDATE_EMAILS.map((email) => email.id)).size).toBe(UPDATE_EMAILS.length);
  });

  it("only list things that are in the changelog, under the same title", () => {
    const titles = new Set(CHANGELOG.map((entry) => entry.title));
    for (const email of UPDATE_EMAILS) for (const item of email.items) expect([email.id, item.title, titles.has(item.title)]).toEqual([email.id, item.title, true]);
  });

  it("use plain words: no emoji, and never promise what we can't show", () => {
    for (const email of UPDATE_EMAILS) {
      const words = [email.subject, email.preheader, email.headline, email.intro, ...email.items.flatMap((item) => [item.title, item.line])].join(" ");
      expect(words).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
      expect(words).not.toMatch(/\b(faster|more reliable|blazing|revolutionary)\b/i);
    }
  });
});

describe("a what's-new email", () => {
  it("says what it must be made of", () => {
    expect(updateEmailProblem(update)).toBeNull();
    expect(updateEmailProblem({ ...update, id: "Dec 5" })).toMatch(/id/);
    expect(updateEmailProblem({ ...update, sendAt: "2026-12-05T10:00:00" })).toMatch(/offset/);
    expect(updateEmailProblem({ ...update, sendAt: "soon" })).toMatch(/offset/);
    expect(updateEmailProblem({ ...update, subject: " " })).toMatch(/subject/);
    expect(updateEmailProblem({ ...update, items: [] })).toMatch(/item/);
    expect(updateEmailProblem({ ...update, items: [{ title: "A thing", line: "" }] })).toMatch(/item/);
  });

  it("goes out from its send time, for a week, and never after", () => {
    const names = (now: string) => updatesToSend(at(now), [update]).map((u) => u.id);
    expect(names("2026-12-05T09:59:59-05:00")).toEqual([]);
    expect(names("2026-12-05T10:00:00-05:00")).toEqual(["2026-12-05"]);
    expect(names("2026-12-12T09:59:59-05:00")).toEqual(["2026-12-05"]);
    expect(names("2026-12-12T10:00:00-05:00")).toEqual([]);
    expect(SEND_WINDOW_DAYS).toBe(7);
    // One that isn't well formed is never sent.
    expect(updatesToSend(at("2026-12-06T10:00:00-05:00"), [{ ...update, items: [] }])).toEqual([]);
  });

  it("is written by first name, lists each change, links the changelog, and is signed by Aki", () => {
    const email = composeUpdateEmail(update, nia, APP, UNSUBSCRIBE);
    expect(email).toMatchObject({ to: "nia@example.com", subject: "New in Post Social: a thing", user_id: nia.user_id, kind: "2026-12-05", type: "update", unsubscribeUrl: UNSUBSCRIBE });
    expect(email.text.startsWith("Hi Nia,\n\nHere's what shipped this week:")).toBe(true);
    expect(email.text).toContain("- A thing. It does <b>this</b> & that.\n- Another thing. It does the other.");
    expect(email.text).toContain(`Read the changelog: ${APP}/changelog`);
    expect(email.text).toContain("Aki\nPost Social");
    expect(email.text).toContain(`Unsubscribe: ${UNSUBSCRIBE}`);

    expect(email.html).toContain("What's new");
    expect(email.html).toContain(`href="${APP}/changelog"`);
    expect(email.html).toContain("Read the changelog");
    expect(email.html).toContain('href="https://www.postsocial.xyz/email/unsubscribe?u=1&amp;t=2"');
    // What we wrote is shown as text, never run as page code.
    expect(email.html).toContain("It does &lt;b&gt;this&lt;/b&gt; &amp; that.");
    expect(email.html).not.toContain("<b>this</b>");
    // The same look as the other emails.
    expect(email.html).toContain("post-social-icon.png");
    expect(email.html).toContain("Post Social</td>");
  });

  it("greets someone with no name plainly", () => {
    expect(composeUpdateEmail(update, { ...nia, name: null }, APP, UNSUBSCRIBE).text.startsWith("Hi there,")).toBe(true);
  });
});

describe("sending what's-new emails", () => {
  // A stand-in database: who is due, and which sends are claimed.
  function world(recipients: Recipient[]) {
    const claimed = new Set<string>();
    const resendIds = new Map<string, string>();
    const sql = (async (query: string, params: unknown[] = []) => {
      if (query.includes("SELECT DISTINCT ON")) return recipients.filter((r) => !claimed.has(`${r.user_id}:${params[0]}`));
      if (query.includes("INSERT INTO public.email_updates")) {
        const key = `${params[0]}:${params[1]}`;
        if (claimed.has(key)) return [];
        claimed.add(key);
        return [{ user_id: params[0] }];
      }
      if (query.includes("UPDATE public.email_updates")) {
        resendIds.set(`${params[0]}:${params[1]}`, String(params[2]));
        return [];
      }
      if (query.includes("DELETE FROM public.email_updates")) {
        claimed.delete(`${params[0]}:${params[1]}`);
        return [];
      }
      throw new Error(`unexpected query: ${query.slice(0, 40)}`);
    }) as Sql;
    return { sql, claimed, resendIds };
  }
  const ben: Recipient = { user_id: "22222222-2222-4222-8222-222222222222", email: "ben@example.com", name: "Ben", workspace_id: "w2" };
  const during = () => at("2026-12-06T12:00:00-05:00");

  it("sends each person the email once, and never again on later sweeps", async () => {
    const { sql, claimed, resendIds } = world([nia, ben]);
    const sent: Email[] = [];
    const deps = { sql, send: async (email: Email) => (sent.push(email), `re_${sent.length}`), appUrl: APP, secret: "secret", now: during, updates: [update] };
    expect(await runUpdateSweep(deps)).toBe(2);
    expect(sent.map((email) => email.to)).toEqual(["nia@example.com", "ben@example.com"]);
    // Each carries that person's own signed unsubscribe link.
    expect(new URL(sent[0].unsubscribeUrl).searchParams.get("u")).toBe(nia.user_id);
    expect(sent[0].unsubscribeUrl).not.toBe(sent[1].unsubscribeUrl);
    expect([...claimed]).toEqual([`${nia.user_id}:2026-12-05`, `${ben.user_id}:2026-12-05`]);
    expect(resendIds.get(`${nia.user_id}:2026-12-05`)).toBe("re_1");

    expect(await runUpdateSweep(deps)).toBe(0);
    expect(sent).toHaveLength(2);
  });

  it("sends nothing before the send time or after the week", async () => {
    const { sql } = world([nia]);
    const sent: Email[] = [];
    const send = async (email: Email) => (sent.push(email), "re");
    expect(await runUpdateSweep({ sql, send, appUrl: APP, secret: "secret", now: () => at("2026-12-05T09:00:00-05:00"), updates: [update] })).toBe(0);
    expect(await runUpdateSweep({ sql, send, appUrl: APP, secret: "secret", now: () => at("2026-12-13T09:00:00-05:00"), updates: [update] })).toBe(0);
    expect(sent).toEqual([]);
  });

  it("gives a failed send back, so the next sweep tries again", async () => {
    const { sql, claimed } = world([nia]);
    const logged: string[] = [];
    const base = { sql, appUrl: APP, secret: "secret", now: during, updates: [update], log: (message: string) => void logged.push(message) };
    expect(await runUpdateSweep({ ...base, send: async () => null })).toBe(0);
    expect(claimed.size).toBe(0);
    expect(logged).toEqual(["update email failed"]);
    expect(await runUpdateSweep({ ...base, send: async () => { throw new Error("network"); } })).toBe(0);
    expect(claimed.size).toBe(0);
    expect(await runUpdateSweep({ ...base, send: async () => "re_ok" })).toBe(1);
    expect(claimed.size).toBe(1);
  });
});
