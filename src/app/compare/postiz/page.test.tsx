import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import PostizComparison from "./page";

vi.mock("../../fonts", () => ({ Fraunces: { variable: "" }, GeistPixelGrid: { variable: "" } }));
vi.mock("../../waitlist-action", () => ({ joinWaitlist: vi.fn() }));

const show = () => {
  render(<PostizComparison />);
  return within(screen.getByRole("main"));
};

it("leads with what Post Social does best, then the rest, then where Postiz wins", () => {
  const main = show();
  expect(main.getByRole("heading", { level: 1 })).toHaveTextContent("Post Social vs Postiz");
  expect(main.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
    "What you pay each month",
    "What your AI agent can do",
    "Networks, hosting and access",
    "When Postiz is the better pick",
    "Moving from Postiz",
    "Questions and answers",
    "Related pages",
  ]);
  // Both marks sit above the headline and again on the columns of each of the three tables.
  expect([...screen.getByRole("main").querySelectorAll("img[data-logo]")].map((img) => img.getAttribute("data-logo"))).toEqual(Array(4).fill(["Post Social", "Postiz"]).flat());
});

it("compares monthly bills at matching account counts and cites each Postiz figure", () => {
  const main = show();
  expect(main.getByRole("row", { name: /^Free plan/ })).toHaveTextContent(/first 2 accounts stay free, with unlimited scheduled posts.*7-day trial/);
  expect(main.getByRole("row", { name: /^Two accounts/ })).toHaveTextContent(/\$0.*\$29\/month on Standard/);
  expect(main.getByRole("row", { name: /^Five accounts/ })).toHaveTextContent(/\$15\/month.*\$29\/month on Standard/);
  expect(main.getByRole("row", { name: /^Eight accounts/ })).toHaveTextContent(/\$30\/month.*\$39\/month on Team/);
  for (const name of [/^Free plan/, /^Two accounts/, /^Five accounts/, /^Eight accounts/]) {
    const [ours, theirs] = within(main.getByRole("row", { name })).getAllByRole("cell");
    expect(within(ours).getByRole("link")).toHaveAttribute("href", "https://www.postsocial.xyz/pricing");
    expect(within(theirs).getByRole("link")).toHaveAttribute("href", "https://postiz.com/pricing");
  }
});

it("lists what an AI agent can do on each, citing Postiz's own list of agent tools", () => {
  const main = show();
  for (const task of [/^Schedule and publish posts/, /^Read how posts did/]) {
    expect(main.getByRole("row", { name: task })).toHaveTextContent(/Yes.*Yes/);
  }
  for (const task of [/^Answer comments/, /^Read and answer DMs/, /^Comment-to-DM automations/, /^Send collected emails/]) {
    const [ours, theirs] = within(main.getByRole("row", { name: task })).getAllByRole("cell");
    expect(ours).toHaveTextContent(/^Yes/);
    expect(theirs).toHaveTextContent("Not among its agent tools.");
    expect(within(theirs).getByRole("link")).toHaveAttribute("href", "https://postiz.com/mcp");
  }
  expect(main.getByRole("row", { name: /^Comment-to-DM automations/ })).toHaveTextContent("Free for the first 100 people each month.");
});

it("keeps networks, self-hosting, the REST API and the MCP server side by side", () => {
  const main = show();
  expect(main.getByRole("row", { name: /^Networks/ })).toHaveTextContent(/Instagram, Facebook Pages, Threads, TikTok, YouTube, LinkedIn, Bluesky and X\..*more than 20 others/);
  expect(main.getByRole("row", { name: /^Self-hosting/ })).toHaveTextContent(/No self-hosted edition is offered\..*your own server/);
  for (const name of [/^REST API/, /^MCP server/]) expect(main.getByRole("row", { name })).toHaveTextContent(/Included on the free tier.*Included on every plan/);
});

it("says plainly when Postiz is the better pick", () => {
  const main = show();
  const pick = main.getByText(/^Choose Postiz if/);
  expect(pick).toHaveTextContent("ten accounts are $39/month on Team against $40 here, and Pro covers 30 accounts for $49/month.");
  expect(within(pick).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["https://postiz.com/mcp", "https://postiz.com/pricing"]);
});

it("offers a way in twice, answers the usual questions and links on to the alternatives", () => {
  const main = show();
  // No public sign-up in tests, so the button is the waitlist's.
  expect(main.getAllByRole("complementary")).toHaveLength(2);
  expect(main.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
    "Is Post Social cheaper than Postiz?",
    "Can my AI agent use Post Social the way it uses Postiz?",
    "Does Post Social post to the same networks as Postiz?",
    "How long does it take to switch from Postiz?",
    "Can I host Post Social myself?",
  ]);
  expect(main.getByRole("link", { name: "how to move from Postiz to Post Social" })).toHaveAttribute("href", "/alternatives/postiz#move");
  expect(main.getByRole("link", { name: "seven Postiz alternatives" })).toHaveAttribute("href", "/alternatives/postiz");
  const data = JSON.parse(screen.getByRole("main").querySelector('script[type="application/ld+json"]')!.textContent!);
  expect(data["@graph"].map((node: { "@type": string }) => node["@type"])).toEqual(["BreadcrumbList", "FAQPage"]);
  expect(data["@graph"][1].mainEntity).toHaveLength(5);
});
