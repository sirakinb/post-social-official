import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SERVER_URL, SETUP, UPLOAD } from "@/content/mcp/shared";
import { MCP_URL, llmsText } from "@/lib/api-docs";
import { MCP_DESCRIPTION, MCP_PAGES, MCP_PATH, MCP_TITLE, MCP_UPDATED, mcpName, mcpPage, mcpPath, type McpPage } from "@/lib/mcp-pages";
import { xPriceText } from "@/lib/pricing";
import { PUBLIC_PATHS, publicPath } from "@/lib/public-pages";
import { operations } from "../../../../backend/lib/api/operations";
import McpServersPage, { metadata } from "../page";
import McpServerPage, { generateMetadata, generateStaticParams } from "./page";

vi.mock("../../fonts", () => ({ Fraunces: { variable: "" }, GeistPixelGrid: { variable: "" } }));
vi.mock("../../waitlist-action", () => ({ joinWaitlist: vi.fn() }));

const props = (slug: string) => ({ params: Promise.resolve({ slug }) });

// Everything a page says in its own words (the setup steps and cost lines are shared).
const words = (page: McpPage) => [
  page.title,
  page.description,
  page.answer,
  page.scope ?? "",
  ...page.tools.map((tool) => tool.does),
  ...page.limits,
  ...page.cannot,
  ...page.prompts.flatMap(({ say, then }) => [say, then]),
  page.cost,
  ...page.questions.flatMap(({ q, a }) => [q, a]),
];
const day = /^\d{4}-\d{2}-\d{2}$/;

it("lists the six networks, in the directory, the sitemap and llms.txt", () => {
  render(<McpServersPage />);
  const main = within(screen.getByRole("main"));
  expect(MCP_PAGES.map(mcpName)).toEqual(["LinkedIn MCP server", "Instagram MCP server", "X MCP server", "YouTube MCP server", "TikTok MCP server", "Facebook MCP server"]);
  expect(MCP_PAGES.map(({ slug }) => slug)).toEqual(["linkedin", "instagram", "x", "youtube", "tiktok", "facebook"]);
  for (const page of MCP_PAGES) expect(main.getByRole("link", { name: mcpName(page) })).toHaveAttribute("href", mcpPath(page.slug));
  expect(generateStaticParams()).toEqual(MCP_PAGES.map(({ slug }) => ({ slug })));

  // One server, eight networks: the two without a page are named, and the address is shown.
  expect(main.getByRole("heading", { level: 1 })).toHaveTextContent(MCP_TITLE);
  expect(main.getByText(SERVER_URL)).toBeInTheDocument();
  expect(main.getByText(/Threads and Bluesky/)).toBeInTheDocument();
  expect(main.getByRole("link", { name: "platform docs" })).toHaveAttribute("href", "/docs/platforms");
  expect(main.getByRole("link", { name: "Setup steps for every AI app" })).toHaveAttribute("href", "/docs/connect");
  for (const network of ["LinkedIn", "Instagram", "X", "YouTube", "TikTok", "Facebook", "Threads", "Bluesky"]) expect(MCP_DESCRIPTION).toContain(network);
  expect(`${MCP_TITLE} ${MCP_DESCRIPTION}`).toMatch(/one MCP server/i);
  expect(MCP_DESCRIPTION.length).toBeLessThanOrEqual(160);
  expect(metadata.title).toBe(`${MCP_TITLE} · Post Social`);
  expect(metadata.alternates?.canonical).toBe("https://www.postsocial.xyz/mcp-servers");
  expect(MCP_UPDATED).toMatch(day);

  // /mcp itself is the server's endpoint, never a page.
  expect(MCP_PATH).toBe("/mcp-servers");
  expect(publicPath("/mcp")).toBeNull();
  expect(SERVER_URL).toBe(MCP_URL);
  expect(PUBLIC_PATHS).toEqual(expect.arrayContaining([MCP_PATH, ...MCP_PAGES.map(({ slug }) => mcpPath(slug))]));
  const llms = llmsText();
  expect(llms).toContain(`- [${MCP_TITLE}](https://www.postsocial.xyz/mcp-servers): ${MCP_DESCRIPTION}`);
  for (const page of MCP_PAGES) expect(llms).toContain(`- [${mcpName(page)}](https://www.postsocial.xyz${mcpPath(page.slug)}): ${page.description}`);
});

it("gives the setup steps of /docs/connect for five apps, with the real address", () => {
  expect(SETUP.map((step) => step.app)).toEqual(["Claude", "ChatGPT", "Claude Code", "Cursor", "Codex"]);
  const code = (app: string) => SETUP.find((step) => step.app === app)?.code;
  expect(SETUP[0].text).toContain("https://claude.ai/customize/connectors");
  expect(SETUP[1].text).toContain("https://chatgpt.com/plugins");
  expect(code("Claude Code")).toBe(`claude mcp add --transport http post-social ${MCP_URL}`);
  expect(JSON.parse(code("Cursor")!)).toEqual({ mcpServers: { "post-social": { url: MCP_URL } } });
  expect(code("Codex")).toBe(`codex mcp add post-social --url ${MCP_URL}\ncodex mcp login post-social`);
});

describe.each(MCP_PAGES.map((page) => [page.slug, page] as const))("%s", (slug, page) => {
  it("answers first, then setup, tools, limits, what it can't do, prompts, cost, questions and links", async () => {
    render(await McpServerPage(props(slug)));
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("heading", { level: 1 })).toHaveTextContent(`${page.network} MCP server`);
    expect(main.getByText(page.answer)).toBeInTheDocument();
    expect(main.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Add the server to your AI agent",
      `What your agent can do on ${page.network}`,
      `${page.network} formats and limits`,
      "What it can't do",
      "Example prompts",
      "What it costs",
      "Questions and answers",
      "Related pages",
    ]);
    expect(main.getAllByRole("heading", { level: 3 }).slice(0, SETUP.length).map((h) => h.textContent)).toEqual(SETUP.map((step) => step.app));
    expect(main.getAllByText(MCP_URL).length).toBeGreaterThan(0);
    expect(main.getByText(`claude mcp add --transport http post-social ${MCP_URL}`)).toBeInTheDocument();
    for (const tool of page.tools) expect(main.getByText(tool.name)).toBeInTheDocument();

    const hrefs = main.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(expect.arrayContaining(["/mcp-servers", "/docs/connect", "/docs/tools", "/docs/platforms", `/docs/platforms#${slug}`, "/pricing", "https://claude.ai/customize/connectors", "https://chatgpt.com/plugins"]));
    expect(hrefs).toEqual(expect.arrayContaining(MCP_PAGES.filter((other) => other.slug !== slug).map((other) => mcpPath(other.slug))));
    expect(hrefs).not.toContain(mcpPath(slug));
    for (const guide of page.guides) expect(main.getByRole("link", { name: guide.label })).toHaveAttribute("href", guide.href);

    // The questions also go out as structured data.
    const data = JSON.parse(document.querySelector('script[type="application/ld+json"]')!.textContent!);
    const faq = data["@graph"].find((node: { "@type": string }) => node["@type"] === "FAQPage");
    expect(faq.mainEntity.map((item: { name: string }) => item.name)).toEqual(page.questions.map(({ q }) => q));
    expect(data["@graph"][0].itemListElement.map((item: { name: string }) => item.name)).toEqual(["MCP server", mcpName(page)]);
  });

  it("has its own address, title and description", async () => {
    const meta = await generateMetadata(props(slug));
    expect(meta.alternates?.canonical).toBe(`https://www.postsocial.xyz/mcp-servers/${slug}`);
    expect(meta.title).toBe(`${page.title} · Post Social`);
    expect(page.title.startsWith(`${page.network} MCP server: `)).toBe(true);
    expect(page.title.length).toBeLessThanOrEqual(60);
    expect(page.description.length).toBeLessThanOrEqual(160);
    // The day its content last changed, for the sitemap: a real day, written as YYYY-MM-DD.
    expect(page.updated).toMatch(day);
    expect(new Date(page.updated).toISOString().slice(0, 10)).toBe(page.updated);
    expect(mcpPage(slug)).toBe(page);
  });

  it("differs from the other five in everything but the setup steps and the cost lines", () => {
    expect(page.tools.length).toBeGreaterThanOrEqual(6);
    expect(page.prompts.length).toBeGreaterThanOrEqual(3);
    expect(page.prompts.length).toBeLessThanOrEqual(4);
    expect(page.questions.length).toBeGreaterThanOrEqual(4);
    for (const other of MCP_PAGES.filter((p) => p.slug !== slug)) {
      expect(other.title).not.toBe(page.title);
      expect(other.description).not.toBe(page.description);
      expect(other.answer).not.toBe(page.answer);
      // The same tool can be on two pages, but what it does there is said in that network's words.
      for (const tool of page.tools) expect(other.tools.map((t) => t.does)).not.toContain(tool.does);
      for (const limit of page.limits) expect(other.limits).not.toContain(limit);
      for (const item of page.cannot.filter((item) => item !== UPLOAD)) expect(other.cannot).not.toContain(item);
      for (const { say, then } of page.prompts) {
        expect(other.prompts.map((p) => p.say)).not.toContain(say);
        expect(other.prompts.map((p) => p.then)).not.toContain(then);
      }
      for (const { q, a } of page.questions) {
        expect(other.questions.map((x) => x.q)).not.toContain(q);
        expect(other.questions.map((x) => x.a)).not.toContain(a);
      }
    }
  });

  it("names only tools the server really offers to everyone", () => {
    // YouTube's channel tools are offered only where a switch is on, so no page names them.
    const offered = new Set(operations.filter((op) => !op.youtube).map((op) => op.name));
    for (const tool of page.tools) expect(offered, tool.name).toContain(tool.name);
    expect(new Set(page.tools.map((tool) => tool.name)).size).toBe(page.tools.length);
    expect(page.tools.map((tool) => tool.name)).toContain("create_post");
  });

  it("says one server, in plain words", () => {
    const text = words(page).join(" ");
    expect(page.questions[0].q).toBe(`Is there an MCP server for ${page.network}?`);
    expect(page.questions[0].a).toMatch(/^Post Social runs one MCP server, at https:\/\/www\.postsocial\.xyz\/mcp, that works with .* and seven other networks\./);
    expect(text).not.toMatch(/MCP servers|six servers|separate server/i);
    // "AI" is never a noun here: it is an AI agent, an AI app, or the network's own AI label.
    expect(text.replace(/\bAI (agent|app|info label)s?\b|\bAI-made\b/g, "")).not.toMatch(/\bAI\b/);
    expect(text).not.toMatch(/\bship(s|ped|ping)?\b|\btested\b|\bbest\b(?! hours)|this one is ours/i);
    expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(page.cost).not.toMatch(/tested/);
    // Plain text: the answers also go out as structured data.
    for (const { a } of page.questions) expect(a).not.toMatch(/\]\(|\*\*|`/);
  });
});

describe("what each network keeps back", () => {
  const cannot = (slug: string) => mcpPage(slug)!.cannot.join(" ");
  const can = (slug: string) => mcpPage(slug)!.tools.map((tool) => `${tool.name} ${tool.does}`).join(" ");

  it("LinkedIn: says near the top that it is not a profile, people, jobs or messages tool", async () => {
    const page = mcpPage("linkedin")!;
    expect(page.scope).toMatch(/does not look up profiles, search for people or jobs, or send LinkedIn messages/);
    render(await McpServerPage(props("linkedin")));
    const main = screen.getByRole("main");
    const text = main.textContent!;
    expect(text.indexOf(page.scope!)).toBeGreaterThan(text.indexOf(page.answer));
    expect(text.indexOf(page.scope!)).toBeLessThan(text.indexOf("Add the server to your AI agent"));
    expect(page.answer).toMatch(/your own LinkedIn profile/);
    expect(cannot("linkedin")).toMatch(/company Page/);
    expect(can("linkedin")).not.toMatch(/comment|message|DM|automation|analytics/i);
    expect(page.guides.map((guide) => guide.href)).toEqual(["/connect/claude-linkedin", "/connect/chatgpt-linkedin"]);
  });

  it("Instagram: Business or Creator accounts, no Stories, DMs within Meta's rules", () => {
    expect(cannot("instagram")).toMatch(/Post Stories/);
    expect(cannot("instagram")).toMatch(/personal Instagram account/);
    expect(cannot("instagram")).toMatch(/24 hours/);
    expect(can("instagram")).toMatch(/create_automation/);
    expect(mcpPage("instagram")!.guides.map((guide) => guide.href)).toEqual(["/connect/claude-instagram", "/connect/chatgpt-instagram"]);
  });

  it("Facebook: Pages only, and no follow check", () => {
    expect(mcpPage("facebook")!.answer).toMatch(/Pages, not personal profiles/);
    expect(cannot("facebook")).toMatch(/personal Facebook profile/);
    expect(cannot("facebook")).toMatch(/follows the Page/);
    expect(can("facebook")).not.toMatch(/follow/i);
  });

  it("TikTok: direct or inbox, photo carousels, no comments or DMs", () => {
    expect(cannot("tiktok")).toMatch(/comments and DMs/);
    expect(can("tiktok")).toMatch(/set_tiktok_delivery/);
    expect(can("tiktok")).not.toMatch(/list_comments|send_message|dm_commenter/);
    expect(mcpPage("tiktok")!.tools.find((tool) => tool.name === "list_analytics")?.does).toBe("Lists your videos with views, likes, comments and shares.");
    expect(mcpPage("tiktok")!.limits.join(" ")).toMatch(/1 to 35 photos/);
    expect(mcpPage("tiktok")!.guides.map((guide) => guide.href)).toEqual(["/connect/claude-tiktok", "/connect/chatgpt-tiktok"]);
  });

  it("YouTube: uploads and stats, nothing that changes the channel or its comments", () => {
    expect(can("youtube")).not.toMatch(/youtube_|list_comments|reply_to_comment|playlist|subtitle/);
    expect(cannot("youtube")).toMatch(/Reply to, hide or delete YouTube comments/);
    expect(cannot("youtube")).toMatch(/playlists or subtitles/);
  });

  it("X: the price per post from the price list, and a card", () => {
    const page = mcpPage("x")!;
    expect(page.answer).toContain(xPriceText());
    expect(page.cost).toContain(xPriceText());
    expect(page.cost).toMatch(/needs a card/);
    expect(cannot("x")).toMatch(/without a card on file/);
    expect(cannot("x")).toMatch(/replies, mentions or DMs/);
    expect(can("x")).toMatch(/set_x_monthly_limit/);
  });

  it("only the networks with automated DMs mention what those cost", () => {
    for (const page of MCP_PAGES) expect(/Automated DMs/.test(page.cost), page.slug).toBe(page.slug === "instagram" || page.slug === "facebook");
  });
});
