import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import ZernioComparison, { metadata } from "./page";

vi.mock("../../fonts", () => ({ Fraunces: { variable: "" }, GeistPixelGrid: { variable: "" } }));
vi.mock("../../waitlist-action", () => ({ joinWaitlist: vi.fn() }));

const show = () => {
  render(<ZernioComparison />);
  return within(screen.getByRole("main"));
};

const OURS = "https://www.postsocial.xyz/pricing";
const THEIRS = "https://zernio.com/pricing";
const hrefs = (cell: HTMLElement) => within(cell).getAllByRole("link").map((a) => a.getAttribute("href"));

it("leads with the monthly bill, then usage, who it is for, the rest and where Zernio wins", () => {
  const main = show();
  expect(main.getByRole("heading", { level: 1 })).toHaveTextContent("Post Social vs Zernio");
  expect(main.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
    "What you pay each month",
    "What is billed on top",
    "Who each one is made for",
    "Networks, hosting and access",
    "When Zernio is the better pick",
    "Moving from Zernio",
    "Questions and answers",
    "Related pages",
  ]);
  expect(main.getByRole("link", { name: "All comparisons" })).toHaveAttribute("href", "/compare");
  // Both marks sit above the headline and again on the columns of each of the three tables.
  expect([...screen.getByRole("main").querySelectorAll("img[data-logo]")].map((img) => img.getAttribute("data-logo"))).toEqual(Array(4).fill(["Post Social", "Zernio"]).flat());
});

it("points search engines and AI agents at the page and its Markdown", () => {
  expect(metadata.title).toBe("Post Social vs Zernio: prices, usage fees and networks");
  expect(metadata.alternates).toEqual({ canonical: "https://www.postsocial.xyz/compare/zernio", types: { "text/markdown": "https://www.postsocial.xyz/markdown/compare/zernio" } });
});

it("compares monthly bills at matching account counts and cites each figure", () => {
  const main = show();
  expect(main.getByRole("row", { name: /^Free tier or trial/ })).toHaveTextContent(/A free tier, not a trial: your first 2 accounts stay free, with no card\..*A free tier too: the first 2 accounts are free, with no card\./);
  expect(main.getByRole("row", { name: /^Two accounts/ })).toHaveTextContent(/\$0.*\$0/);
  expect(main.getByRole("row", { name: /^Five accounts/ })).toHaveTextContent(/\$15\/month.*\$18\/month/);
  expect(main.getByRole("row", { name: /^Ten accounts/ })).toHaveTextContent(/\$40\/month.*\$48\/month/);
  expect(main.getByRole("row", { name: /^Twenty accounts/ })).toHaveTextContent(/\$65\/month.*\$78\/month/);
  for (const name of [/^Free tier or trial/, /^Two accounts/, /^Five accounts/, /^Ten accounts/, /^Twenty accounts/]) {
    const [ours, theirs] = within(main.getByRole("row", { name })).getAllByRole("cell");
    expect(hrefs(ours)).toEqual([OURS]);
    expect(hrefs(theirs)).toEqual([THEIRS]);
  }
});

it("sets out the fees and limits outside the price per account, where Zernio is often ahead", () => {
  const main = show();
  const cells = (name: RegExp) => within(main.getByRole("row", { name })).getAllByRole("cell");
  const [ourX, theirX] = cells(/^Posts to X/);
  expect(ourX).toHaveTextContent("5 cents each, 25 cents with a link. Needs a card.");
  expect(theirX).toHaveTextContent("1.5 cents each, 20 cents with a link: X's own rates with no markup, paid from a prepaid balance.");
  expect(hrefs(theirX)).toEqual(["https://docs.zernio.com/platforms/twitter"]);
  const [ourDms, theirDms] = cells(/^Comment-to-DM automations/);
  expect(ourDms).toHaveTextContent("Free for the first 100 people each month, then 2 cents a person.");
  expect(theirDms).toHaveTextContent("Free for the first 2,000 runs each month, then $2 per 1,000.");
  const [ourMessages, theirMessages] = cells(/^Messages you send/);
  expect(ourMessages).toHaveTextContent("Replies you type in the inbox are not billed.");
  expect(hrefs(ourMessages)).toEqual(["https://www.postsocial.xyz/docs/billing"]);
  expect(theirMessages).toHaveTextContent("Free for the first 10,000 each month, then $1 per 10,000.");
  const [ourPosts, theirPosts] = cells(/^Posts each month/);
  expect(ourPosts).toHaveTextContent("Up to 3,000 published posts.");
  expect(hrefs(ourPosts)).toEqual(["https://www.postsocial.xyz/docs/limits"]);
  expect(theirPosts).toHaveTextContent("Unlimited.");
  for (const theirs of [theirDms, theirMessages, theirPosts]) expect(hrefs(theirs)).toEqual([THEIRS]);
});

it("keeps networks, self-hosting, the REST API and the MCP server side by side", () => {
  const main = show();
  const cells = (name: RegExp) => within(main.getByRole("row", { name })).getAllByRole("cell");
  expect(main.getByRole("row", { name: /^Networks/ })).toHaveTextContent(/Instagram, Facebook Pages, Threads, TikTok, YouTube, LinkedIn, Bluesky and X\..*Those eight and others, including Pinterest, Google Business Profile, Telegram, Discord and Slack\./);
  expect(hrefs(cells(/^Networks/)[1])).toEqual(["https://docs.zernio.com/platforms"]);
  expect(main.getByRole("row", { name: /^Self-hosting/ })).toHaveTextContent(/No self-hosted edition is offered\..*no self-hosted edition is listed\..*Its MCP server can also run on your own machine\./);
  expect(hrefs(cells(/^Self-hosting/)[1])).toEqual([THEIRS, "https://docs.zernio.com/mcp/setup"]);
  const [ourApi, theirApi] = cells(/^REST API/);
  expect(ourApi).toHaveTextContent("Included on the free tier and for paying customers: 5,000 calls a day free, 50,000 with a card.");
  expect(theirApi).toHaveTextContent(/Included on every account\..*60 requests a minute with up to 2 accounts, 600 from 3\./);
  expect(hrefs(theirApi)).toEqual([THEIRS, "https://docs.zernio.com/guides/rate-limits"]);
  const [ourMcp, theirMcp] = cells(/^MCP server/);
  expect(ourMcp).toHaveTextContent("Included on the free tier and for paying customers.");
  expect(theirMcp).toHaveTextContent("Included at no extra cost.");
  expect(hrefs(theirMcp)).toEqual(["https://zernio.com/mcp"]);
});

it("says plainly who Zernio is for and when it is the better pick", () => {
  const main = show();
  expect(main.getByText(/^Zernio says it is/)).toHaveTextContent("“built for developers and teams with technical resources”, and that it also connects to n8n, Make and Zapier.");
  const pick = main.getByText(/^Choose Zernio if/);
  expect(pick).toHaveTextContent("if you publish to Pinterest, Google Business Profile, Telegram, Discord or Slack");
  expect(pick).toHaveTextContent("at 1.5 cents a post against 5 cents here");
  expect(pick).toHaveTextContent("with 2,000 free runs a month.");
  expect(hrefs(pick)).toEqual(["https://zernio.com", "https://docs.zernio.com/platforms", "https://docs.zernio.com/platforms/twitter", THEIRS]);
});

it("offers a way in twice, answers the usual questions and stays under 900 words", () => {
  const main = show();
  // No public sign-up in tests, so the button is the waitlist's.
  expect(main.getAllByRole("complementary")).toHaveLength(2);
  expect(main.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
    "Is Post Social cheaper than Zernio?",
    "Does Post Social post to the same networks as Zernio?",
    "Do I need to write code to use either one?",
    "Can I host Post Social or Zernio myself?",
  ]);
  const page = screen.getByRole("main");
  const data = JSON.parse(page.querySelector('script[type="application/ld+json"]')!.textContent!);
  expect(data["@graph"].map((node: { "@type": string }) => node["@type"])).toEqual(["BreadcrumbList", "FAQPage"]);
  expect(data["@graph"][0].itemListElement.map((item: { item: string }) => item.item)).toEqual(["https://www.postsocial.xyz/compare", "https://www.postsocial.xyz/compare/zernio"]);
  expect(data["@graph"][1].mainEntity).toHaveLength(4);
  const copy = page.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("script, form, button").forEach((node) => node.remove());
  expect(copy.textContent!.trim().split(/\s+/).length).toBeLessThan(900);
});
