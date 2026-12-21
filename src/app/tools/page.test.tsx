import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FREE_TOOLS, toolName, toolPath, toolsJsonLd } from "@/lib/free-tools";
import { PUBLIC_PATHS } from "@/lib/public-pages";
import FreeToolsPage, { metadata } from "./page";

vi.mock("../fonts", () => ({ Fraunces: { variable: "font-fraunces" }, GeistPixelGrid: { variable: "font-pixel" } }));
vi.mock("../waitlist-action", () => ({ joinWaitlist: vi.fn(async () => ({ ok: true })) }));

describe("FreeToolsPage", () => {
  it("lists every free tool with a link to its page", () => {
    render(<FreeToolsPage />);
    const main = screen.getByRole("main");
    expect(within(main).getByRole("heading", { level: 1, name: "Free tools" })).toBeInTheDocument();
    const links = within(main).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual(FREE_TOOLS.map((tool) => [toolName(tool), toolPath(tool.slug)]));
    expect(within(main).getAllByRole("listitem")).toHaveLength(6);
    expect(within(main).getByText("Headlines that fit in 220 characters, ready to copy.")).toBeInTheDocument();
    expect(within(main).getByText("Bios that fit in 80 characters, ready to copy.")).toBeInTheDocument();
    expect(main.textContent).not.toMatch(/\bAI-powered\b|trusted by|accounts are free|\d[\d,]* (users|creators|people)/i);
  });

  it("is linked from the footer of the public site, and is in the sitemap", () => {
    render(<FreeToolsPage />);
    expect(within(screen.getByRole("navigation", { name: "Resources" })).getByRole("link", { name: "Free tools" })).toHaveAttribute("href", "/tools");
    expect(PUBLIC_PATHS).toContain("/tools");
  });

  it("tells search engines its title, its address and the tools it lists", () => {
    expect(metadata.title).toBe("Free tools · Post Social");
    expect(String(metadata.description).length).toBeLessThanOrEqual(160);
    expect(metadata.alternates).toMatchObject({ canonical: "https://www.postsocial.xyz/tools", types: { "text/markdown": "https://www.postsocial.xyz/markdown/tools" } });
    const graph = toolsJsonLd()["@graph"] as Record<string, unknown>[];
    expect(graph.map((node) => node["@type"])).toEqual(["CollectionPage", "BreadcrumbList", "Organization"]);
    const items = (graph[0].mainEntity as { itemListElement: { name: string; url: string }[] }).itemListElement;
    expect(items.map((item) => item.url)).toEqual(FREE_TOOLS.map((tool) => `https://www.postsocial.xyz${toolPath(tool.slug)}`));
  });
});
