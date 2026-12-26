import { render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { pageMarkdown } from "@/lib/page-markdown";
import { RECIPES } from "@/lib/recipes";
import { SITE } from "@/lib/site";
import GuidesPage, { metadata } from "./page";

describe("GuidesPage", () => {
  it("keeps the docs heading and shows the recipes in place of the placeholder", () => {
    render(<GuidesPage />);
    expect(screen.getByText("Post Social / Docs / Guides and recipes")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Recipes" })).toBeInTheDocument();
    expect(screen.getByText(/^Choose from 36 prompts for ChatGPT or Claude\. Select the words in brackets to add your details, then copy the prompt into your chat\./)).toBeInTheDocument();
    expect(document.querySelectorAll("article")).toHaveLength(RECIPES.length);
    expect(document.body.textContent).not.toMatch(/Coming soon|This page will hold prompts|Each one will be tried against the real tools/);
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("is titled and described for search, at the same address, and open to search engines", () => {
    expect(metadata.title).toBe("Social media prompts for Claude and ChatGPT | Post Social");
    expect(metadata.alternates.canonical).toBe(`${SITE}/docs/guides`);
    for (const word of ["publish", "schedule", "comments", "analytics", "Claude", "ChatGPT"]) expect(metadata.description).toContain(word);
    expect(metadata.description.length).toBeLessThanOrEqual(180);
    expect(metadata).not.toHaveProperty("robots");
  });

  it("arrives from the server with every prompt in it, including the ones not open", () => {
    const html = renderToStaticMarkup(<GuidesPage />);
    for (const recipe of RECIPES) {
      expect(html, recipe.slug).toContain(`id="${recipe.slug}"`);
      expect(html, recipe.slug).toContain(`id="prompt-${recipe.slug}"`);
    }
    for (const id of ["beginner", "intermediate", "advanced", "walkthrough"]) expect(html).toContain(`<section id="${id}"`);
    // No tool names, tracking or script in what is sent.
    expect(html).not.toMatch(/list_posts|create_post|validate_post|verifyWith/);
  });

  it("carries the prompts in the Markdown version agents read", () => {
    const html = `<html><head><title>${metadata.title}</title><meta name="description" content="${metadata.description}"></head><body><main>${renderToStaticMarkup(<GuidesPage />)}</main></body></html>`;
    const markdown = pageMarkdown(html, "/docs/guides");
    expect(markdown).toContain(`url: ${SITE}/docs/guides`);
    expect(markdown).toContain("# Recipes");
    for (const heading of ["## Beginner", "## Intermediate", "## Advanced", "## Reel walkthrough"]) expect(markdown).toContain(heading);
    const flat = markdown.replace(/\\([[\]_*.~>#+!-])/g, "$1").replace(/\s+/g, " ");
    for (const recipe of RECIPES) {
      expect(flat, recipe.slug).toContain(recipe.title);
      expect(flat, recipe.slug).toContain(recipe.prompt.replace(/\s+/g, " "));
      expect(flat, recipe.slug).toContain(recipe.expect);
    }
    expect(flat).toContain("Copying here won’t post anything.");
    expect(markdown).toContain(`(${SITE}/docs/connect)`);
  });
});
