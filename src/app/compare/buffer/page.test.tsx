import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { COMPARISONS } from "@/lib/comparisons";
import { PUBLIC_PATHS, markdownPath, publicPath } from "@/lib/public-pages";
import BufferComparison, { metadata } from "./page";

vi.mock("../../fonts", () => ({ Fraunces: { variable: "" }, GeistPixelGrid: { variable: "" } }));
vi.mock("../../waitlist-action", () => ({ joinWaitlist: vi.fn() }));

const show = () => {
  render(<BufferComparison />);
  return within(screen.getByRole("main"));
};

const OURS = "https://www.postsocial.xyz/pricing";
const OUR_LIMITS = "https://www.postsocial.xyz/docs/limits";
const PRICING = "https://buffer.com/pricing";
const RATES = "https://buffer.com/pricing.md";
const TOOLS = "https://developers.buffer.com/guides/integrations/mcp.html";
const hrefs = (cell: HTMLElement) => within(cell).getAllByRole("link").map((a) => a.getAttribute("href"));

it("leads with the monthly bill, then what an AI agent can do, the rest and where Buffer wins", () => {
  const main = show();
  expect(main.getByRole("heading", { level: 1 })).toHaveTextContent("Post Social vs Buffer");
  expect(main.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
    "What you pay each month",
    "What your AI agent can do",
    "Networks, hosting and access",
    "When Buffer is the better pick",
    "Moving from Buffer",
    "Questions and answers",
    "Related pages",
  ]);
  expect(main.getByRole("link", { name: "All comparisons" })).toHaveAttribute("href", "/compare");
  // Both marks sit above the headline and again on the columns of each of the three tables.
  expect([...screen.getByRole("main").querySelectorAll("img[data-logo]")].map((img) => img.getAttribute("data-logo"))).toEqual(Array(4).fill(["Post Social", "Buffer"]).flat());
});

it("is listed in the directory, the sitemap and the Markdown route, beside the pages already there", () => {
  expect(COMPARISONS.find(({ href }) => href === "/compare/buffer")).toEqual(expect.objectContaining({ title: "Post Social vs. Buffer", logos: ["Post Social", "Buffer"] }));
  expect(COMPARISONS.map(({ href }) => href)).toContain("/compare/postiz");
  expect(new Set(COMPARISONS.map(({ href }) => href)).size).toBe(COMPARISONS.length);
  expect(PUBLIC_PATHS).toContain("/compare/buffer");
  expect(markdownPath(publicPath("/compare/buffer/")!)).toBe("/markdown/compare/buffer");
  expect(metadata.title).toBe("Post Social vs Buffer: prices, free plans and AI agent tools");
  expect(metadata.alternates).toEqual({ canonical: "https://www.postsocial.xyz/compare/buffer", types: { "text/markdown": "https://www.postsocial.xyz/markdown/compare/buffer" } });
});

it("compares monthly bills at matching account counts and cites each figure", () => {
  const main = show();
  const cells = (name: RegExp) => within(main.getByRole("row", { name })).getAllByRole("cell");
  const [ourFree, theirFree] = cells(/^Free plan or trial/);
  expect(ourFree).toHaveTextContent("A free plan, not a trial: your first 2 accounts stay free, with no limit on scheduled posts.");
  expect(theirFree).toHaveTextContent("A free plan too: up to 3 channels, each holding 10 scheduled posts at a time. Paid plans start with a 14-day trial.");
  expect([hrefs(ourFree), hrefs(theirFree)]).toEqual([[OURS], [PRICING]]);
  // Buffer's Free plan holds up to three accounts, so those rows give both of its prices.
  expect(main.getByRole("row", { name: /^Two accounts/ })).toHaveTextContent(/\$0 .*\$0 on Free .*or \$12\/month on Essentials/);
  expect(main.getByRole("row", { name: /^Three accounts/ })).toHaveTextContent(/\$5\/month .*\$0 on Free .*or \$18\/month on Essentials/);
  for (const name of [/^Two accounts/, /^Three accounts/]) expect([hrefs(cells(name)[0]), hrefs(cells(name)[1])]).toEqual([[OURS], [PRICING, RATES]]);
  expect(main.getByRole("row", { name: /^Five accounts/ })).toHaveTextContent(/\$15\/month.*\$30\/month on Essentials/);
  expect(main.getByRole("row", { name: /^Ten accounts/ })).toHaveTextContent(/\$40\/month.*\$60\/month on Essentials/);
  expect(main.getByRole("row", { name: /^Twenty-five accounts/ })).toHaveTextContent(/\$77\.50\/month.*\$120\/month on Essentials/);
  for (const name of [/^Five accounts/, /^Ten accounts/, /^Twenty-five accounts/]) expect([hrefs(cells(name)[0]), hrefs(cells(name)[1])]).toEqual([[OURS], [RATES]]);
});

it("separates monthly from yearly billing and states the fees on each side", () => {
  const main = show();
  expect(main.getByRole("table", { name: /^Prices in USD, billed monthly/ })).toBeInTheDocument();
  const billed = main.getByText(/^On a paid Buffer plan/);
  expect(billed).toHaveTextContent("On a paid Buffer plan every channel is billed, the three free ones included.");
  expect(billed).toHaveTextContent("Billed yearly, Essentials is $5 a channel a month ($60 a year) for the first ten.");
  expect(hrefs(billed)).toEqual([PRICING, RATES]);
  const x = main.getByText(/^Posting to X through Post Social/);
  expect(x).toHaveTextContent("Posts cost 5 cents each, 25 cents with a link.");
  expect(x).toHaveTextContent("Buffer's pricing page lists no separate fee for posts to X.");
  expect(hrefs(x)).toEqual([OURS, PRICING]);
});

it("lists what an AI agent can do on each, citing Buffer's own list of MCP tools", () => {
  const main = show();
  const cells = (name: RegExp) => within(main.getByRole("row", { name })).getAllByRole("cell");
  for (const task of [/^Schedule and publish posts/, /^Read how posts did/]) {
    expect(main.getByRole("row", { name: task })).toHaveTextContent(/Yes.*Yes/);
    expect(hrefs(cells(task)[1])).toEqual([TOOLS]);
  }
  // Replying to comments is in Buffer's app, so that is said before what its agent tools leave out.
  const [ourComments, theirComments] = cells(/^Answer comments/);
  expect(ourComments).toHaveTextContent("Yes, on Instagram, Facebook Pages and Threads.");
  expect(theirComments).toHaveTextContent("You reply in Buffer's own inbox.");
  expect(theirComments).toHaveTextContent("Not among its agent tools.");
  expect(hrefs(theirComments)).toEqual([PRICING, TOOLS]);
  for (const task of [/^Read and answer DMs/, /^Comment-to-DM automations/]) {
    const [ours, theirs] = cells(task);
    expect(ours).toHaveTextContent(/^Yes/);
    expect(theirs).toHaveTextContent("Not among its agent tools.");
    expect(hrefs(theirs)).toEqual([TOOLS]);
  }
  expect(main.getByRole("row", { name: /^Comment-to-DM automations/ })).toHaveTextContent("Free for the first 100 people each month.");
});

it("keeps networks, post limits, self-hosting, the REST API and the MCP server side by side", () => {
  const main = show();
  const cells = (name: RegExp) => within(main.getByRole("row", { name })).getAllByRole("cell");
  expect(main.getByRole("row", { name: /^Networks/ })).toHaveTextContent(/Instagram, Facebook Pages, Threads, TikTok, YouTube, LinkedIn, Bluesky and X\..*Those eight and Pinterest, Mastodon, Google Business Profile and Substack\./);
  expect(hrefs(cells(/^Networks/)[1])).toEqual([PRICING]);
  const [ourPosts, theirPosts] = cells(/^Posts/);
  expect(ourPosts).toHaveTextContent("No limit on posts waiting in the queue. Up to 3,000 published a month.");
  expect(theirPosts).toHaveTextContent("Free: 10 scheduled per channel at a time. Paid: unlimited, under a fair use cap of 5,000 per channel.");
  expect([hrefs(ourPosts), hrefs(theirPosts)]).toEqual([[OUR_LIMITS], [PRICING]]);
  expect(main.getByRole("row", { name: /^Self-hosting/ })).toHaveTextContent(/No self-hosted edition is offered\..*Hosted by Buffer; no self-hosted edition is listed\./);
  const [ourApi, theirApi] = cells(/^REST API/);
  expect(ourApi).toHaveTextContent("Included on the free tier and for paying customers: 5,000 calls a day free, 50,000 with a card.");
  expect(theirApi).toHaveTextContent("Buffer's API is GraphQL; its guide moves users of the older REST API across.");
  expect(theirApi).toHaveTextContent("Included on every plan: 600 requests in 24 hours on Free, 1,800 on Essentials, and 1,000 or 3,000 per channel in 30 days.");
  expect([hrefs(ourApi), hrefs(theirApi)]).toEqual([[OUR_LIMITS], ["https://developers.buffer.com/guides/rest-migration.html", PRICING]]);
  const [ourMcp, theirMcp] = cells(/^MCP server/);
  expect(ourMcp).toHaveTextContent("Included on the free tier and for paying customers.");
  expect(theirMcp).toHaveTextContent("Included on every plan, Free too. It shares the API's limits.");
  expect(hrefs(theirMcp)).toEqual(["https://buffer.com/mcp"]);
});

it("says plainly when Buffer is the better pick", () => {
  const main = show();
  const pick = main.getByText(/^Choose Buffer if/);
  expect(pick).toHaveTextContent("if you have exactly three accounts and a queue of 10 posts on each is enough, since its Free plan covers them");
  expect(pick).toHaveTextContent("if you publish to Pinterest, Mastodon, Google Business Profile or Substack.");
  expect(pick).toHaveTextContent("its Team plan, from $12 a channel a month, adds unlimited team members and approval workflows.");
  expect(pick).toHaveTextContent("from 87 accounts Essentials is below Post Social's price, and 100 accounts are $245/month against $265 here.");
  expect(hrefs(pick)).toEqual([PRICING, RATES, RATES]);
});

it("offers a way in twice, answers the usual questions and stays under 900 words", () => {
  const main = show();
  // No public sign-up in tests, so the button is the waitlist's.
  expect(main.getAllByRole("complementary")).toHaveLength(2);
  expect(main.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
    "Is Post Social cheaper than Buffer?",
    "How do the free plans compare?",
    "Does Post Social post to the same networks as Buffer?",
    "Can my AI agent use Post Social the way it uses Buffer?",
  ]);
  const page = screen.getByRole("main");
  const data = JSON.parse(page.querySelector('script[type="application/ld+json"]')!.textContent!);
  expect(data["@graph"].map((node: { "@type": string }) => node["@type"])).toEqual(["BreadcrumbList", "FAQPage"]);
  expect(data["@graph"][0].itemListElement.map((item: { item: string }) => item.item)).toEqual(["https://www.postsocial.xyz/compare", "https://www.postsocial.xyz/compare/buffer"]);
  expect(data["@graph"][1].mainEntity).toHaveLength(4);
  const copy = page.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("script, form, button").forEach((node) => node.remove());
  expect(copy.textContent!.trim().split(/\s+/).length).toBeLessThan(900);
});
