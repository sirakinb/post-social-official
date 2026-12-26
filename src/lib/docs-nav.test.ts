import { describe, expect, it } from "vitest";
import { DOCS_NAV, DOCS_PAGES, docsNeighbours, searchDocs } from "./docs-nav";

describe("docs map", () => {
  it("has the sidebar groups in order", () => {
    expect(DOCS_NAV.map((g) => g.title)).toEqual(["Get started", "Concepts", "Connect your AI", "Platforms", "Guides and recipes", "Troubleshooting", "API and CLI reference", "Billing"]);
  });
  it("lists each page once", () => {
    const hrefs = DOCS_PAGES.map((p) => p.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    for (const old of ["/docs", "/docs/quickstart", "/docs/billing", "/docs/connect", "/docs/cli", "/docs/api", "/docs/tools"]) expect(hrefs).toContain(old);
  });
  it("marks no page as coming soon, and says what the recipes are for", () => {
    expect(DOCS_PAGES.filter((p) => p.soon)).toEqual([]);
    const recipes = DOCS_PAGES.find((p) => p.href === "/docs/guides");
    expect(recipes?.title).toBe("Recipes");
    expect(recipes?.description).toBe("Prompts to copy into ChatGPT or Claude for publishing, scheduling, replies, automations and analytics.");
    expect(recipes?.description).not.toMatch(/soon|ready-to-use/i);
    expect(docsNeighbours("/docs/guides").previous?.href).toBe("/docs/automations");
    expect(docsNeighbours("/docs/guides").next?.href).toBe("/docs/troubleshooting");
  });
  it("finds previous and next pages", () => {
    expect(docsNeighbours("/docs").previous).toBeUndefined();
    expect(docsNeighbours("/docs").next?.href).toBe("/docs/quickstart");
    expect(docsNeighbours("/docs/billing/").previous?.href).toBe("/docs/limits");
    expect(docsNeighbours("/docs/billing").next).toBeUndefined();
    expect(docsNeighbours("/elsewhere")).toEqual({ previous: undefined, next: undefined });
  });
  it("searches titles, descriptions and keywords", () => {
    expect(searchDocs("tiktok").map((p) => p.href)).toContain("/docs/platforms");
    expect(searchDocs("claude code").map((p) => p.href)).toContain("/docs/connect");
    // Every app with steps on the Connect page is found by name (the list is src/lib/connect-apps.ts).
    for (const name of ["rakazo", "openclaw", "gemini cli", "meta muse", "integrations"]) expect(searchDocs(name).map((p) => p.href)).toContain("/docs/connect");
    // The recipes are found by the jobs they do, not only by the word "recipes".
    for (const words of ["recipes", "prompts", "comment to dm", "trial reels", "newsletter", "shorts", "lead capture", "cross-post", "schedule week", "chatgpt"]) expect(searchDocs(words).map((p) => p.href), words).toContain("/docs/guides");
    expect(searchDocs("")).toEqual([]);
    expect(searchDocs("zzzzqq")).toEqual([]);
  });
});
