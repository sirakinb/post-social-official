import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CONNECT_DESCRIPTION, CONNECT_GUIDES, connectName, connectPath } from "@/lib/connect-guides";
import { PUBLIC_PATHS } from "@/lib/public-pages";
import ConnectGuidesPage, { metadata } from "../page";
import ConnectGuidePage, { generateMetadata } from "./page";

vi.mock("../../fonts", () => ({ Fraunces: { variable: "" }, GeistPixelGrid: { variable: "" } }));
vi.mock("../../waitlist-action", () => ({ joinWaitlist: vi.fn() }));

const props = (slug: string) => ({ params: Promise.resolve({ slug }) });

it("lists Claude and ChatGPT for Instagram, TikTok and LinkedIn, in the directory and the sitemap", () => {
  render(<ConnectGuidesPage />);
  const main = within(screen.getByRole("main"));
  expect(CONNECT_GUIDES.map(connectName)).toEqual(["Connect Claude to Instagram", "Connect ChatGPT to Instagram", "Connect Claude to TikTok", "Connect ChatGPT to TikTok", "Connect Claude to LinkedIn", "Connect ChatGPT to LinkedIn"]);
  expect(metadata.title).toBe("Connect Claude and ChatGPT to Instagram, TikTok and LinkedIn · Post Social");
  for (const network of new Set(CONNECT_GUIDES.map((guide) => guide.network))) expect(CONNECT_DESCRIPTION).toContain(network);
  for (const guide of CONNECT_GUIDES) expect(main.getByRole("link", { name: connectName(guide) })).toHaveAttribute("href", connectPath(guide.slug));
  expect(PUBLIC_PATHS).toEqual(expect.arrayContaining(["/connect", ...CONNECT_GUIDES.map(({ slug }) => connectPath(slug))]));
});

describe.each(CONNECT_GUIDES.map((guide) => [guide.slug, guide] as const))("%s", (slug, guide) => {
  it("answers first, then gives three steps, things to ask and what it can't do", async () => {
    render(await ConnectGuidePage(props(slug)));
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("heading", { level: 1 })).toHaveTextContent(connectName(guide));
    expect(main.getByText(guide.answer)).toBeInTheDocument();
    expect(main.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["What you need", "Set it up", `Things to ask ${guide.app}`, `What ${guide.app} can do on ${guide.network}`, "What it can't do", "How you stay in control", "What it costs", "Questions and answers", "More guides"]);
    expect(guide.steps).toHaveLength(3);
    // The app's own directory is where the setup starts.
    const directory = guide.app === "Claude" ? "https://claude.ai/customize/connectors" : "https://chatgpt.com/plugins";
    expect(main.getAllByRole("link").map((a) => a.getAttribute("href"))).toContain(directory);
    expect(main.getByRole("link", { name: "Add it by hand" })).toHaveAttribute("href", `/docs/connect#${guide.app.toLowerCase()}`);
  });

  it("has its own words and main address", async () => {
    const meta = await generateMetadata(props(slug));
    expect(meta.alternates?.canonical).toBe(`https://www.postsocial.xyz/connect/${slug}`);
    expect(guide.description.length).toBeLessThanOrEqual(165);
    expect(guide.title.length).toBeLessThanOrEqual(62);
    // The day its content last changed, for the sitemap: a real day, written as YYYY-MM-DD.
    expect(guide.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new Date(guide.updated).toISOString().slice(0, 10)).toBe(guide.updated);
    for (const other of CONNECT_GUIDES.filter((g) => g.slug !== slug)) {
      expect(other.answer).not.toBe(guide.answer);
      expect(other.asks.map((a) => a.say)).not.toEqual(expect.arrayContaining([guide.asks[0].say]));
      for (const { q } of guide.questions) expect(other.questions.map((x) => x.q)).not.toContain(q);
    }
  });

  it("doesn't promise what the network keeps back", () => {
    if (guide.network === "TikTok") {
      expect(guide.cannot.join(" ")).toMatch(/comments and DMs/);
      expect(guide.can.join(" ")).not.toMatch(/watch time|reach|saves|DMs/);
    } else if (guide.network === "LinkedIn") {
      // People looking for a "LinkedIn MCP" often want these. It does none of them.
      const cannot = guide.cannot.join(" ");
      for (const kept of [/other people's profiles|someone else's profile/, /search LinkedIn for people or jobs/i, /messages/, /Company Page/, /comments/]) expect(cannot).toMatch(kept);
      expect(guide.can.join(" ")).toMatch(/your (own )?LinkedIn profile/);
      expect(guide.can.join(" ")).not.toMatch(/Page|messages|DMs|views|reach|followers|automation/i);
      const server = guide.questions.find(({ q }) => /LinkedIn MCP server/.test(q));
      expect(server?.a).toMatch(/https:\/\/www\.postsocial\.xyz\/mcp/);
      expect(server?.a).toMatch(/does not .*profiles.*people or jobs.*messages/);
      // Plain text: the answers also go out as structured data.
      for (const { a } of guide.questions) expect(a).not.toMatch(/\]\(|\*\*|`/);
    } else {
      expect(guide.cannot.join(" ")).toMatch(/personal Instagram account/);
    }
  });
});
