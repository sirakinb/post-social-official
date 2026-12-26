import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { COMPARISONS } from "@/lib/comparisons";
import { PUBLIC_PATHS, markdownPath, publicPath } from "@/lib/public-pages";
import PublerComparison, { metadata } from "./page";

vi.mock("../../fonts", () => ({ Fraunces: { variable: "" }, GeistPixelGrid: { variable: "" } }));
vi.mock("../../waitlist-action", () => ({ joinWaitlist: vi.fn() }));

const show = () => {
  render(<PublerComparison />);
  return within(screen.getByRole("main"));
};

const OURS = "https://www.postsocial.xyz/pricing";
const OUR_LIMITS = "https://www.postsocial.xyz/docs/limits";
const PLANS = "https://publer.com/plans";
const TRIAL = "https://publer.com/plans/business";
const MCP = "https://publer.com/integrations/mcp";
const MCP_SETUP = "https://publer.com/help/en/article/how-to-set-up-and-use-publers-mcp-server-14orlq0";
const API = "https://publer.com/docs";
const LIMITS = "https://publer.com/docs/getting-started/rate-limits";
const hrefs = (cell: HTMLElement) => within(cell).getAllByRole("link").map((a) => a.getAttribute("href"));

it("leads with the monthly bill, then what an AI agent can do, the rest and where Publer wins", () => {
  const main = show();
  expect(main.getByRole("heading", { level: 1 })).toHaveTextContent("Post Social vs Publer");
  expect(main.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
    "What you pay each month",
    "What your AI agent can do",
    "Networks, hosting and access",
    "When Publer is the better pick",
    "Moving from Publer",
    "Questions and answers",
    "Related pages",
  ]);
  expect(main.getByRole("link", { name: "All comparisons" })).toHaveAttribute("href", "/compare");
  // Both marks sit above the headline and again on the columns of each of the three tables.
  expect([...screen.getByRole("main").querySelectorAll("img[data-logo]")].map((img) => img.getAttribute("data-logo"))).toEqual(Array(4).fill(["Post Social", "Publer"]).flat());
  expect(main.getByText(/^How we checked/)).toHaveTextContent("every Publer figure was read from Publer's own site on December 25, 2026");
});

it("is listed in the directory, the sitemap and the Markdown route, beside the pages already there", () => {
  expect(COMPARISONS.find(({ href }) => href === "/compare/publer")).toEqual(expect.objectContaining({ title: "Post Social vs. Publer", logos: ["Post Social", "Publer"] }));
  expect(COMPARISONS.map(({ href }) => href)).toEqual(expect.arrayContaining(["/compare/postiz", "/compare/zernio", "/compare/buffer"]));
  expect(new Set(COMPARISONS.map(({ href }) => href)).size).toBe(COMPARISONS.length);
  expect(PUBLIC_PATHS).toContain("/compare/publer");
  expect(markdownPath(publicPath("/compare/publer/")!)).toBe("/markdown/compare/publer");
  expect(metadata.title).toBe("Post Social vs Publer: prices, free plans and AI agent tools");
  expect(metadata.alternates).toEqual({ canonical: "https://www.postsocial.xyz/compare/publer", types: { "text/markdown": "https://www.postsocial.xyz/markdown/compare/publer" } });
});

it("compares monthly bills at matching account counts, on both Publer plans, and cites each figure", () => {
  const main = show();
  const cells = (name: RegExp) => within(main.getByRole("row", { name })).getAllByRole("cell");
  const [ourFree, theirFree] = cells(/^Free plan or trial/);
  expect(ourFree).toHaveTextContent("A free plan, not a trial: your first 2 accounts stay free, with no limit on scheduled posts.");
  expect(theirFree).toHaveTextContent("A free plan too: 3 accounts, none on X, each holding 10 scheduled posts at a time.");
  expect(theirFree).toHaveTextContent("Paid plans start with a 14-day trial.");
  expect([hrefs(ourFree), hrefs(theirFree)]).toEqual([[OURS], [PLANS, TRIAL]]);
  // Publer's Free plan holds up to three accounts, so those rows show its free and paid prices.
  expect(main.getByRole("row", { name: /^Two accounts/ })).toHaveTextContent(/\$0 .*\$0 on Free, or \$9\/month on Professional, \$17\/month on Business/);
  expect(main.getByRole("row", { name: /^Three accounts/ })).toHaveTextContent(/\$5\/month .*\$0 on Free, or \$12\/month on Professional, \$21\/month on Business/);
  expect(main.getByRole("row", { name: /^Five accounts/ })).toHaveTextContent(/\$15\/month .*\$20\/month on Professional, \$35\/month on Business/);
  // The row where Publer's Professional plan costs less is shown too.
  expect(main.getByRole("row", { name: /^Ten accounts/ })).toHaveTextContent(/\$40\/month .*\$36\/month on Professional, \$63\/month on Business/);
  expect(main.getByRole("row", { name: /^Twenty-five accounts/ })).toHaveTextContent(/\$77\.50\/month .*\$92\/month on Professional, \$161\/month on Business/);
  for (const name of [/^Two accounts/, /^Three accounts/, /^Five accounts/, /^Ten accounts/, /^Twenty-five accounts/]) expect([hrefs(cells(name)[0]), hrefs(cells(name)[1])]).toEqual([[OURS], [PLANS]]);
});

it("says how each side bills and states the fees on each", () => {
  const main = show();
  expect(main.getByRole("table", { name: /^Prices in USD, billed monthly/ })).toBeInTheDocument();
  const rates = main.getByText(/^Publer charges/);
  expect(rates).toHaveTextContent("Publer charges $5 for one account, $9 for two and $4 each from three on Professional ($10, $17 and $7 on Business), and every 10th account is free.");
  expect(rates).toHaveTextContent("Billed yearly, both plans are 20% less. VAT is not included.");
  expect(hrefs(rates)).toEqual([PLANS]);
  const x = main.getByText(/^Posting to X through Post Social/);
  expect(x).toHaveTextContent("Posts cost 5 cents each, 25 cents with a link.");
  expect(x).toHaveTextContent("Publer connects X on paid plans only and lists no separate fee for posts to X.");
  expect(hrefs(x)).toEqual([OURS, PLANS]);
});

it("lists what an AI agent can do on each, citing Publer's own pages", () => {
  const main = show();
  const cells = (name: RegExp) => within(main.getByRole("row", { name })).getAllByRole("cell");
  expect(main.getByRole("row", { name: /^Schedule and publish posts/ })).toHaveTextContent(/Yes.*Yes/);
  expect(hrefs(cells(/^Schedule and publish posts/)[1])).toEqual([MCP]);
  const [, theirStats] = cells(/^Read how posts did/);
  expect(theirStats).toHaveTextContent("Yes, and how competitors did.");
  expect(hrefs(theirStats)).toEqual([MCP]);
  const [ourComments, theirComments] = cells(/^Answer comments/);
  expect(ourComments).toHaveTextContent("Yes, on Instagram, Facebook Pages and Threads.");
  // What Publer's pages do not list is said that way, with the page, and never as a flat "no".
  expect(theirComments).toHaveTextContent("Not among the tasks its MCP page lists.");
  expect(theirComments).toHaveTextContent("Publer can schedule a first comment on your own post.");
  expect(hrefs(theirComments)).toEqual([MCP, PLANS]);
  const [ourDms, theirDms] = cells(/^Read and answer DMs/);
  expect(ourDms).toHaveTextContent("Yes, on Instagram and Facebook Pages.");
  expect(theirDms).toHaveTextContent("Not among the tasks its MCP page lists.");
  const [ourFlows, theirFlows] = cells(/^Comment-to-DM automations/);
  expect(ourFlows).toHaveTextContent("Yes. Free for the first 100 people each month.");
  expect(within(ourFlows).getByRole("link", { name: "How they work" })).toHaveAttribute("href", "/docs/automations");
  expect(theirFlows).toHaveTextContent("Not among the tasks its MCP page lists.");
  expect([hrefs(theirDms), hrefs(theirFlows)]).toEqual([[MCP], [MCP]]);
});

it("keeps networks, post limits, self-hosting, the REST API and the MCP server side by side", () => {
  const main = show();
  const cells = (name: RegExp) => within(main.getByRole("row", { name })).getAllByRole("cell");
  expect(main.getByRole("row", { name: /^Networks/ })).toHaveTextContent(/Instagram, Facebook Pages, Threads, TikTok, YouTube, LinkedIn, Bluesky and X\..*Those eight and Pinterest, Mastodon, Google Business Profile, Telegram and WordPress\./);
  expect(hrefs(cells(/^Networks/)[1])).toEqual([PLANS]);
  const [ourPosts, theirPosts] = cells(/^Posts/);
  expect(ourPosts).toHaveTextContent("No limit on posts waiting in the queue. Up to 3,000 published a month.");
  expect(theirPosts).toHaveTextContent("Free: 10 scheduled per account at a time.");
  expect(theirPosts).toHaveTextContent("Paid: unlimited, under daily limits such as 20 Instagram posts per account on Professional.");
  expect([hrefs(ourPosts), hrefs(theirPosts)]).toEqual([[OUR_LIMITS], [PLANS, LIMITS]]);
  expect(main.getByRole("row", { name: /^Self-hosting/ })).toHaveTextContent(/No self-hosted edition is offered\..*Hosted by Publer; no self-hosted edition is listed\./);
  expect(hrefs(cells(/^Self-hosting/)[1])).toEqual([PLANS]);
  const [ourApi, theirApi] = cells(/^REST API/);
  expect(ourApi).toHaveTextContent("Included on the free tier and for paying customers: 5,000 calls a day free, 50,000 with a card.");
  expect(theirApi).toHaveTextContent("On Business and Enterprise only: up to 100 requests every 2 minutes.");
  expect([hrefs(ourApi), hrefs(theirApi)]).toEqual([[OUR_LIMITS], [API]]);
  const [ourMcp, theirMcp] = cells(/^MCP server/);
  expect(ourMcp).toHaveTextContent("Included on the free tier and for paying customers.");
  expect(theirMcp).toHaveTextContent("On Business and Enterprise only.");
  expect(hrefs(theirMcp)).toEqual([MCP_SETUP]);
});

it("says plainly when Publer is the better pick", () => {
  const main = show();
  const pick = main.getByText(/^Choose Publer if/);
  expect(pick).toHaveTextContent("Choose Publer if you publish to Pinterest, Mastodon, Google Business Profile, Telegram or WordPress, or post to X often: it lists no fee per post");
  expect(pick).toHaveTextContent("and allows 50 a day on Professional.");
  expect(pick).toHaveTextContent("Its Free plan suits three accounts with a short queue.");
  expect(pick).toHaveTextContent("If you need no API or MCP server, Professional costs less from 10 to 12 accounts: 10 are $36/month against $40 here.");
  expect(pick).toHaveTextContent("It also brings RSS automations and, on Business, post recycling and competitor analysis.");
  expect(hrefs(pick)).toEqual([PLANS, LIMITS, PLANS]);
});

it("offers a way in twice, answers the usual questions and stays under 900 words", () => {
  const main = show();
  // No public sign-up in tests, so the button is the waitlist's.
  expect(main.getAllByRole("complementary")).toHaveLength(2);
  expect(main.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
    "Is Post Social cheaper than Publer?",
    "How do the free plans compare?",
    "Can my AI agent use Post Social the way it uses Publer?",
  ]);
  const page = screen.getByRole("main");
  const data = JSON.parse(page.querySelector('script[type="application/ld+json"]')!.textContent!);
  expect(data["@graph"].map((node: { "@type": string }) => node["@type"])).toEqual(["BreadcrumbList", "FAQPage"]);
  expect(data["@graph"][0].itemListElement.map((item: { item: string }) => item.item)).toEqual(["https://www.postsocial.xyz/compare", "https://www.postsocial.xyz/compare/publer"]);
  expect(data["@graph"][1].mainEntity).toHaveLength(3);
  const copy = page.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("script, form, button").forEach((node) => node.remove());
  // Tags become spaces, so a table cell's last word and the next cell's first count as two.
  // The limit is on the page's own writing: the list of related pages is navigation, so it is left out.
  copy.querySelector('section[aria-labelledby="related-pages"]')?.remove();
  const words = copy.innerHTML.replace(/<[^>]+>/g, " ").trim().split(/\s+/).length;
  expect(words, `${words} words`).toBeLessThan(900);
});
