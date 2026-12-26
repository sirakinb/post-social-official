import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { COMPARISONS } from "@/lib/comparisons";
import { PUBLIC_PATHS, markdownPath, publicPath } from "@/lib/public-pages";
import MetricoolComparison, { metadata } from "./page";

vi.mock("../../fonts", () => ({ Fraunces: { variable: "" }, GeistPixelGrid: { variable: "" } }));
vi.mock("../../waitlist-action", () => ({ joinWaitlist: vi.fn() }));

const show = () => {
  render(<MetricoolComparison />);
  return within(screen.getByRole("main"));
};

const OURS = "https://www.postsocial.xyz/pricing";
const OUR_LIMITS = "https://www.postsocial.xyz/docs/limits";
const PRICING = "https://metricool.com/pricing";
const FREE = "https://help.metricool.com/main-differences-between-free-and-paid-plans-bl0v9";
const MCP = "https://metricool.com/metricool-mcp-claude";
const MCP_LIMITS = "https://help.metricool.com/mcp-limits-and-plan-requirements-h72jg";
const API = "https://help.metricool.com/mcp-vs-api-access-what-is-the-difference-5y3ib";
const hrefs = (cell: HTMLElement) => within(cell).getAllByRole("link").map((a) => a.getAttribute("href"));

it("leads with the monthly bill, then what an AI agent can do, the rest and where Metricool wins", () => {
  const main = show();
  expect(main.getByRole("heading", { level: 1 })).toHaveTextContent("Post Social vs Metricool");
  expect(main.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
    "What you pay each month",
    "What your AI agent can do",
    "Networks, hosting and access",
    "When Metricool is the better pick",
    "Moving from Metricool",
    "Questions and answers",
    "Related pages",
  ]);
  expect(main.getByRole("link", { name: "All comparisons" })).toHaveAttribute("href", "/compare");
  // Both marks sit above the headline and again on the columns of each of the three tables.
  expect([...screen.getByRole("main").querySelectorAll("img[data-logo]")].map((img) => img.getAttribute("data-logo"))).toEqual(Array(4).fill(["Post Social", "Metricool"]).flat());
});

it("is listed in the directory, the sitemap and the Markdown route, beside the pages already there", () => {
  expect(COMPARISONS.find(({ href }) => href === "/compare/metricool")).toEqual(expect.objectContaining({ title: "Post Social vs. Metricool", logos: ["Post Social", "Metricool"] }));
  expect(COMPARISONS.map(({ href }) => href)).toEqual(expect.arrayContaining(["/compare/postiz", "/compare/zernio", "/compare/buffer"]));
  expect(new Set(COMPARISONS.map(({ href }) => href)).size).toBe(COMPARISONS.length);
  expect(PUBLIC_PATHS).toContain("/compare/metricool");
  expect(markdownPath(publicPath("/compare/metricool/")!)).toBe("/markdown/compare/metricool");
  expect(metadata.title).toBe("Post Social vs Metricool: prices, free plans and AI agent tools");
  expect(metadata.alternates).toEqual({ canonical: "https://www.postsocial.xyz/compare/metricool", types: { "text/markdown": "https://www.postsocial.xyz/markdown/compare/metricool" } });
});

it("compares monthly bills at matching account counts and cites each figure", () => {
  const main = show();
  const cells = (name: RegExp) => within(main.getByRole("row", { name })).getAllByRole("cell");
  const [ourFree, theirFree] = cells(/^Free plan or trial/);
  expect(ourFree).toHaveTextContent("A free plan, not a trial: your first 2 accounts stay free, with no limit on scheduled posts.");
  expect(theirFree).toHaveTextContent("A free plan too, with no end date: 1 brand, up to 20 posts a month, without LinkedIn or X.");
  expect([hrefs(ourFree), hrefs(theirFree)]).toEqual([[OURS], [FREE]]);
  // Metricool bills brands, so each row gives its price for the fewest and the most brands those accounts can be.
  expect(main.getByRole("row", { name: /^Two accounts/ })).toHaveTextContent(/\$0 .*\$0 on Free as one brand, or \$25\/month on Starter as two\./);
  expect(main.getByRole("row", { name: /^Five accounts/ })).toHaveTextContent(/\$15\/month .*\$0 on Free as one brand, or \$25\/month on Starter as two to five\./);
  expect(main.getByRole("row", { name: /^Ten accounts/ })).toHaveTextContent(/\$40\/month .*\$25\/month on Starter as up to five brands, or \$45\/month as six to ten\./);
  expect(main.getByRole("row", { name: /^Twenty-five accounts/ })).toHaveTextContent(/\$77\.50\/month .*From \$25\/month on Starter as up to five brands to \$107\/month on Advanced as twenty-five\./);
  for (const name of [/^Two accounts/, /^Five accounts/, /^Ten accounts/, /^Twenty-five accounts/]) expect([hrefs(cells(name)[0]), hrefs(cells(name)[1])]).toEqual([[OURS], [PRICING]]);
});

it("separates monthly from yearly billing and states the fees on each side", () => {
  const main = show();
  expect(main.getByRole("table", { name: /^Prices in USD before tax, billed monthly/ })).toBeInTheDocument();
  const billed = main.getByText(/^Billed yearly/);
  expect(billed).toHaveTextContent("Billed yearly, Starter is $20 a month for up to five brands and $36 for up to ten.");
  expect(hrefs(billed)).toEqual([PRICING]);
  const x = main.getByText(/^Posting to X through Post Social/);
  expect(x).toHaveTextContent("Posts cost 5 cents each, 25 cents with a link.");
  expect(x).toHaveTextContent("On Metricool, X is an add-on to a paid plan: $10 a month for each connected X account.");
  expect(hrefs(x)).toEqual([OURS, PRICING]);
});

it("lists what an AI agent can do on each, citing Metricool's own tool list and help article", () => {
  const main = show();
  const cells = (name: RegExp) => within(main.getByRole("row", { name })).getAllByRole("cell");
  expect(main.getByRole("row", { name: /^Schedule and publish posts/ })).toHaveTextContent(/Yes.*Yes/);
  expect(cells(/^Read how posts did/)[1]).toHaveTextContent("Yes, and competitors' posts and ad campaigns too.");
  for (const task of [/^Schedule and publish posts/, /^Read how posts did/]) expect(hrefs(cells(task)[1])).toEqual([MCP]);
  // Replying to comments is in Metricool's app, so that is said before what its MCP server leaves out.
  const [ourComments, theirComments] = cells(/^Answer comments/);
  expect(ourComments).toHaveTextContent("Yes, on Instagram, Facebook Pages and Threads.");
  expect(theirComments).toHaveTextContent("You reply in Metricool's own inbox.");
  expect(theirComments).toHaveTextContent("Not available through its MCP server.");
  expect(hrefs(theirComments)).toEqual([PRICING, MCP_LIMITS]);
  const [ourDms, theirDms] = cells(/^Read and answer DMs/);
  expect(ourDms).toHaveTextContent("Yes, on Instagram and Facebook Pages.");
  expect(theirDms).toHaveTextContent("Not available through its MCP server.");
  expect(hrefs(theirDms)).toEqual([MCP_LIMITS]);
  const [ourFlows, theirFlows] = cells(/^Comment-to-DM automations/);
  expect(ourFlows).toHaveTextContent("Yes. Free for the first 100 people each month.");
  expect(theirFlows).toHaveTextContent("Set up in Metricool's app as Flows, an add-on to a paid plan: $12 a month for 2,500 runs.");
  expect(theirFlows).toHaveTextContent("Not among its agent tools.");
  expect(hrefs(theirFlows)).toEqual([PRICING, MCP]);
});

it("keeps networks, post limits, self-hosting, the REST API and the MCP server side by side", () => {
  const main = show();
  const cells = (name: RegExp) => within(main.getByRole("row", { name })).getAllByRole("cell");
  expect(main.getByRole("row", { name: /^Networks/ })).toHaveTextContent(/Instagram, Facebook Pages, Threads, TikTok, YouTube, LinkedIn, Bluesky and X\..*Those eight, with LinkedIn on paid plans and X as an add-on, and Pinterest and Google Business Profile\. It also tracks Twitch\./);
  expect(hrefs(cells(/^Networks/)[1])).toEqual([PRICING]);
  const [ourPosts, theirPosts] = cells(/^Posts/);
  expect(ourPosts).toHaveTextContent("No limit on posts waiting in the queue. Up to 3,000 published a month.");
  expect(theirPosts).toHaveTextContent("Free: 20 a month. Paid: unlimited, under a fair use policy.");
  expect([hrefs(ourPosts), hrefs(theirPosts)]).toEqual([[OUR_LIMITS], [PRICING]]);
  expect(main.getByRole("row", { name: /^Self-hosting/ })).toHaveTextContent(/No self-hosted edition is offered\..*Hosted by Metricool; no self-hosted edition is listed\./);
  const [ourApi, theirApi] = cells(/^REST API/);
  expect(ourApi).toHaveTextContent("Included on the free tier and for paying customers: 5,000 calls a day free, 50,000 with a card.");
  expect(theirApi).toHaveTextContent("An HTTP API called with a token, on the Advanced and Custom plans only.");
  expect(theirApi).toHaveTextContent("Advanced starts at $67/month.");
  expect([hrefs(ourApi), hrefs(theirApi)]).toEqual([[OUR_LIMITS], [API, PRICING]]);
  const [ourMcp, theirMcp] = cells(/^MCP server/);
  expect(ourMcp).toHaveTextContent("Included on the free tier and for paying customers.");
  expect(theirMcp).toHaveTextContent("Included on every plan, Free too, within that plan's limits.");
  expect(hrefs(theirMcp)).toEqual([MCP_LIMITS]);
});

it("says plainly when Metricool is the better pick", () => {
  const main = show();
  const pick = main.getByText(/^Choose Metricool if/);
  expect(pick).toHaveTextContent("it tracks competitors, exports PDF and PowerPoint reports and shows Meta, Google and TikTok ad campaigns beside your posts");
  expect(pick).toHaveTextContent("It is also good value when each brand is on many networks: five brands with five profiles each, 25 accounts, are $25/month on Starter against $77.50 here.");
  expect(pick).toHaveTextContent("Pick it too for Pinterest or Google Business Profile, for frequent posts to X at a flat $10 a month, or for client access, roles and post approvals, which come with Advanced.");
  expect(hrefs(pick)).toEqual([PRICING, MCP, PRICING]);
});

it("points to the steps for moving and to the other Metricool alternatives", () => {
  const main = show();
  expect(main.getByRole("link", { name: "how to move from Metricool to Post Social" })).toHaveAttribute("href", "/alternatives/metricool#move");
  expect(main.getByRole("link", { name: "six Metricool alternatives" })).toHaveAttribute("href", "/alternatives/metricool");
  expect(PUBLIC_PATHS).toContain("/alternatives/metricool");
});

it("offers a way in twice, answers the usual questions and stays under 900 words", () => {
  const main = show();
  // No public sign-up in tests, so the button is the waitlist's.
  expect(main.getAllByRole("complementary")).toHaveLength(2);
  expect(main.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
    "Is Post Social cheaper than Metricool?",
    "How do the free plans compare?",
    "Does Post Social post to the same networks as Metricool?",
    "Can my AI agent use Post Social the way it uses Metricool?",
  ]);
  const page = screen.getByRole("main");
  const data = JSON.parse(page.querySelector('script[type="application/ld+json"]')!.textContent!);
  expect(data["@graph"].map((node: { "@type": string }) => node["@type"])).toEqual(["BreadcrumbList", "FAQPage"]);
  expect(data["@graph"][0].itemListElement.map((item: { item: string }) => item.item)).toEqual(["https://www.postsocial.xyz/compare", "https://www.postsocial.xyz/compare/metricool"]);
  expect(data["@graph"][1].mainEntity).toHaveLength(4);
  const copy = page.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("script, form, button").forEach((node) => node.remove());
  expect(copy.textContent!.trim().split(/\s+/).length).toBeLessThan(900);
});
