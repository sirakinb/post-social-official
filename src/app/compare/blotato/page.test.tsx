import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { COMPARISONS } from "@/lib/comparisons";
import { PUBLIC_PATHS, markdownPath, publicPath } from "@/lib/public-pages";
import BlotatoComparison, { metadata } from "./page";

vi.mock("../../fonts", () => ({ Fraunces: { variable: "" }, GeistPixelGrid: { variable: "" } }));
vi.mock("../../waitlist-action", () => ({ joinWaitlist: vi.fn() }));

const show = () => {
  render(<BlotatoComparison />);
  return within(screen.getByRole("main"));
};

const OURS = "https://www.postsocial.xyz/pricing";
const OUR_LIMITS = "https://www.postsocial.xyz/docs/limits";
const PRICING = "https://www.blotato.com/pricing";
const MCP = "https://www.blotato.com/mcp";
const ANALYTICS = "https://help.blotato.com/web-app-features/analytics";
const LIMITS = "https://help.blotato.com/api-and-mcp-concepts/rate-limits";
const hrefs = (cell: HTMLElement) => within(cell).getAllByRole("link").map((a) => a.getAttribute("href"));

it("leads with the monthly bill, then what an AI agent can do, the rest and where Blotato wins", () => {
  const main = show();
  expect(main.getByRole("heading", { level: 1 })).toHaveTextContent("Post Social vs Blotato");
  expect(main.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
    "What you pay each month",
    "What your AI agent can do",
    "Networks, hosting and access",
    "When Blotato is the better pick",
    "Moving from Blotato",
    "Questions and answers",
    "Related pages",
  ]);
  expect(main.getByRole("link", { name: "All comparisons" })).toHaveAttribute("href", "/compare");
  // Both marks sit above the headline and again on the columns of each of the three tables.
  expect([...screen.getByRole("main").querySelectorAll("img[data-logo]")].map((img) => img.getAttribute("data-logo"))).toEqual(Array(4).fill(["Post Social", "Blotato"]).flat());
});

it("is listed in the directory, the sitemap and the Markdown route, beside the pages already there", () => {
  expect(COMPARISONS.find(({ href }) => href === "/compare/blotato")).toEqual(expect.objectContaining({ title: "Post Social vs. Blotato", logos: ["Post Social", "Blotato"] }));
  expect(COMPARISONS.map(({ href }) => href)).toEqual(expect.arrayContaining(["/compare/postiz", "/compare/zernio", "/compare/buffer"]));
  expect(new Set(COMPARISONS.map(({ href }) => href)).size).toBe(COMPARISONS.length);
  expect(PUBLIC_PATHS).toContain("/compare/blotato");
  expect(markdownPath(publicPath("/compare/blotato/")!)).toBe("/markdown/compare/blotato");
  expect(metadata.title).toBe("Post Social vs Blotato: prices, free tier and AI agent tools");
  expect(metadata.alternates).toEqual({ canonical: "https://www.postsocial.xyz/compare/blotato", types: { "text/markdown": "https://www.postsocial.xyz/markdown/compare/blotato" } });
});

it("compares monthly bills at matching account counts and cites each figure", () => {
  const main = show();
  const cells = (name: RegExp) => within(main.getByRole("row", { name })).getAllByRole("cell");
  const [ourFree, theirFree] = cells(/^Free plan or trial/);
  expect(ourFree).toHaveTextContent("A free plan, not a trial: your first 2 accounts stay free, with no limit on scheduled posts.");
  expect(theirFree).toHaveTextContent("No free plan. A 7-day trial that needs a card and covers up to 5 published posts, without the API or the MCP server.");
  expect([hrefs(ourFree), hrefs(theirFree)]).toEqual([[OURS], [PRICING]]);
  expect(main.getByRole("row", { name: /^Two accounts/ })).toHaveTextContent(/\$0 .*\$29\/month on Solo/);
  expect(main.getByRole("row", { name: /^Five accounts/ })).toHaveTextContent(/\$15\/month .*\$29\/month on Solo/);
  // Past the five accounts Solo includes, its price counts the extra account slots.
  expect(main.getByRole("row", { name: /^Ten accounts/ })).toHaveTextContent(/\$40\/month .*\$54\/month on Solo: \$29 plus 5 extra accounts at \$5 each\./);
  expect(main.getByRole("row", { name: /^Twenty-five accounts/ })).toHaveTextContent(/\$77\.50\/month .*\$97\/month on Team/);
  // The row where Blotato costs less is shown too.
  expect(main.getByRole("row", { name: /^Fifty accounts/ })).toHaveTextContent(/\$140\/month .*\$97\/month on Team/);
  for (const name of [/^Two accounts/, /^Five accounts/, /^Ten accounts/, /^Twenty-five accounts/, /^Fifty accounts/]) expect([hrefs(cells(name)[0]), hrefs(cells(name)[1])]).toEqual([[OURS], [PRICING]]);
});

it("says how each side bills and states the fees on each", () => {
  const main = show();
  expect(main.getByRole("table", { name: /^Prices in USD, billed monthly/ })).toBeInTheDocument();
  const billed = main.getByText(/^Blotato is billed monthly only/);
  expect(billed).toHaveTextContent("Blotato is billed monthly only, with no yearly price. An extra account slot is billed whether or not an account is connected to it.");
  expect(hrefs(billed)).toEqual([PRICING]);
  const x = main.getByText(/^Posting to X through Post Social/);
  expect(x).toHaveTextContent("Posts cost 5 cents each, 25 cents with a link.");
  expect(x).toHaveTextContent("Blotato charges no per-post fees.");
  expect(hrefs(x)).toEqual([OURS, PRICING]);
});

it("lists what an AI agent can do on each, citing Blotato's own pages", () => {
  const main = show();
  const cells = (name: RegExp) => within(main.getByRole("row", { name })).getAllByRole("cell");
  expect(main.getByRole("row", { name: /^Schedule and publish posts/ })).toHaveTextContent(/Yes.*Yes/);
  expect(hrefs(cells(/^Schedule and publish posts/)[1])).toEqual([MCP]);
  const [ourStats, theirStats] = cells(/^Read how posts did/);
  expect(ourStats).toHaveTextContent("Yes, and posts made outside Post Social are counted too.");
  expect(theirStats).toHaveTextContent("Yes, for posts published through Blotato.");
  expect(hrefs(theirStats)).toEqual([ANALYTICS]);
  const [ourComments, theirComments] = cells(/^Answer comments/);
  expect(ourComments).toHaveTextContent("Yes, on Instagram, Facebook Pages and Threads.");
  expect(theirComments).toHaveTextContent("Yes, on Instagram and Facebook.");
  const [ourDms, theirDms] = cells(/^Read and answer DMs/);
  expect(ourDms).toHaveTextContent("Yes, on Instagram and Facebook Pages.");
  expect(theirDms).toHaveTextContent("Yes, on Instagram and Facebook.");
  expect([hrefs(theirComments), hrefs(theirDms)]).toEqual([[MCP], [MCP]]);
  const [ourFlows, theirFlows] = cells(/^Comment-to-DM automations/);
  expect(ourFlows).toHaveTextContent("Yes. Free for the first 100 people each month.");
  expect(within(ourFlows).getByRole("link", { name: "How they work" })).toHaveAttribute("href", "/docs/automations");
  expect(theirFlows).toHaveTextContent("Yes, on 2 accounts, then $9 a month for each extra one. Solo includes 3,000 active contacts a month, then $0.02 each.");
  expect(hrefs(theirFlows)).toEqual([PRICING]);
  // What Blotato does and Post Social does not is a row of its own.
  const [ourMedia, theirMedia] = cells(/^Make images and videos/);
  expect(ourMedia).toHaveTextContent("No. Bring your own.");
  expect(theirMedia).toHaveTextContent("Yes, with AI credits: 1,250 a month on Solo.");
  expect(hrefs(theirMedia)).toEqual([PRICING]);
});

it("keeps networks, post limits, self-hosting, the REST API and the MCP server side by side", () => {
  const main = show();
  const cells = (name: RegExp) => within(main.getByRole("row", { name })).getAllByRole("cell");
  expect(main.getByRole("row", { name: /^Networks/ })).toHaveTextContent(/Instagram, Facebook Pages, Threads, TikTok, YouTube, LinkedIn, Bluesky and X\..*Those eight and Pinterest, Slack, Discord, Google Business Profile and Telegram\./);
  expect(hrefs(cells(/^Networks/)[1])).toEqual([MCP]);
  const [ourPosts, theirPosts] = cells(/^Posts/);
  expect(ourPosts).toHaveTextContent("No limit on posts waiting in the queue. Up to 3,000 published a month.");
  expect(theirPosts).toHaveTextContent("The queue holds 200 on Solo, 1,000 on Team, 10,000 on Agency.");
  expect([hrefs(ourPosts), hrefs(theirPosts)]).toEqual([[OUR_LIMITS], [PRICING]]);
  const [, theirHosting] = cells(/^Self-hosting/);
  expect(main.getByRole("row", { name: /^Self-hosting/ })).toHaveTextContent(/No self-hosted edition is offered\..*Hosted by Blotato, and not self-hostable\./);
  expect(hrefs(theirHosting)).toEqual([MCP]);
  const [ourApi, theirApi] = cells(/^REST API/);
  expect(ourApi).toHaveTextContent("Included on the free tier and for paying customers: 5,000 calls a day free, 50,000 with a card.");
  expect(theirApi).toHaveTextContent("On paid plans only: creating an API key ends the trial and starts the paid plan.");
  expect(theirApi).toHaveTextContent("Up to 30 new posts a minute.");
  expect([hrefs(ourApi), hrefs(theirApi)]).toEqual([[OUR_LIMITS], [PRICING, LIMITS]]);
  const [ourMcp, theirMcp] = cells(/^MCP server/);
  expect(ourMcp).toHaveTextContent("Included on the free tier and for paying customers.");
  expect(theirMcp).toHaveTextContent("On paid plans only, with the same tools on each.");
  expect(hrefs(theirMcp)).toEqual([MCP]);
});

it("says plainly when Blotato is the better pick", () => {
  const main = show();
  const pick = main.getByText(/^Choose Blotato if/);
  expect(pick).toHaveTextContent("Choose Blotato if you want the content made too: its plans come with credits for AI images and videos.");
  expect(pick).toHaveTextContent("Pick it as well if you publish to Pinterest, Slack, Discord, Google Business Profile or Telegram.");
  expect(pick).toHaveTextContent("It suits frequent posting to X, since it charges no per-post fees, and automations that reach thousands of people: Solo includes 3,000 active contacts, while 3,000 people here are $28 a month on top of accounts.");
  expect(pick).toHaveTextContent("And it costs less for a long account list: from 33 accounts Team covers up to 50 for $97/month, against $140 here for 50.");
  expect(hrefs(pick)).toEqual([PRICING, MCP, PRICING]);
});

it("points to the steps for moving and to the other Blotato alternatives", () => {
  const main = show();
  expect(main.getByRole("link", { name: "how to move from Blotato to Post Social" })).toHaveAttribute("href", "/alternatives/blotato#move");
  expect(main.getByRole("link", { name: "six Blotato alternatives" })).toHaveAttribute("href", "/alternatives/blotato");
  expect(PUBLIC_PATHS).toContain("/alternatives/blotato");
});

it("offers a way in twice, answers the usual questions and stays under 900 words", () => {
  const main = show();
  // No public sign-up in tests, so the button is the waitlist's.
  expect(main.getAllByRole("complementary")).toHaveLength(2);
  expect(main.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
    "Is Post Social cheaper than Blotato?",
    "Does Blotato have a free plan?",
    "Can my AI agent use Post Social the way it uses Blotato?",
  ]);
  const page = screen.getByRole("main");
  const data = JSON.parse(page.querySelector('script[type="application/ld+json"]')!.textContent!);
  expect(data["@graph"].map((node: { "@type": string }) => node["@type"])).toEqual(["BreadcrumbList", "FAQPage"]);
  expect(data["@graph"][0].itemListElement.map((item: { item: string }) => item.item)).toEqual(["https://www.postsocial.xyz/compare", "https://www.postsocial.xyz/compare/blotato"]);
  expect(data["@graph"][1].mainEntity).toHaveLength(3);
  const copy = page.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("script, form, button").forEach((node) => node.remove());
  // Tags become spaces, so a table cell's last word and the next cell's first count as two.
  // The limit is on the page's own writing: the list of related pages is navigation, so it is left out.
  copy.querySelector('section[aria-labelledby="related-pages"]')?.remove();
  expect(copy.innerHTML.replace(/<[^>]+>/g, " ").trim().split(/\s+/).length).toBeLessThan(900);
});
