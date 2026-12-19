import { describe, expect, it } from "vitest";
import { template } from "@/content/free-tools/template";
import { llmsText } from "./api-docs";
import { writeBios } from "./bio-writer";
import { explainerWords, FREE_TOOLS, freeTool, toolJsonLd, toolName, toolPath } from "./free-tools";
import { PUBLIC_PATHS, publicPath } from "./public-pages";

// Every free tool page has to pass these, so a page made from the template is checked the
// day it is added (docs/free-tool-pages.md).
describe("free tools", () => {
  it("includes the Instagram bio generator", () => {
    expect(freeTool("instagram-bio-generator")).toMatchObject({ platform: "Instagram", field: "bio", limit: 150 });
    expect(freeTool("no-such-tool")).toBeNull();
  });

  it("has a page for each of the six platforms, named the way people search", () => {
    expect(FREE_TOOLS.map((tool) => tool.slug)).toEqual(["instagram-bio-generator", "linkedin-headline-generator", "tiktok-bio-generator", "x-bio-generator", "threads-bio-generator", "bluesky-bio-generator"]);
    expect(FREE_TOOLS.map(toolName)).toEqual(["Instagram bio generator", "LinkedIn headline generator", "TikTok bio generator", "X (Twitter) bio generator", "Threads bio generator", "Bluesky bio generator"]);
    expect(FREE_TOOLS.map((tool) => tool.limit)).toEqual([150, 220, 80, 160, 150, 256]);
    // X's bio and LinkedIn's headline are shown on one line.
    expect(FREE_TOOLS.filter((tool) => !tool.lineBreaks).map((tool) => tool.platform)).toEqual(["LinkedIn", "X"]);
  });

  it.each(FREE_TOOLS.map((tool) => [tool.slug, tool] as const))("%s writes text that fits its platform", (_slug, tool) => {
    const longest = { role: "r".repeat(60), audience: "a".repeat(60), proof: "p".repeat(60), action: "c".repeat(60) };
    const everyday = { role: "Wedding photographer", audience: "couples in Austin", proof: "200+ weddings since 2019", action: "Book a free call below" };
    expect(writeBios(everyday, tool.limit, { lineBreaks: tool.lineBreaks }).length).toBeGreaterThanOrEqual(5);
    for (const answers of [everyday, longest, { ...longest, emoji: true }]) {
      const bios = writeBios(answers, tool.limit, { lineBreaks: tool.lineBreaks });
      // Even answers as long as the boxes allow leave something to choose from on the shortest limit.
      expect(bios.length).toBeGreaterThanOrEqual(2);
      for (const bio of bios) {
        expect(bio.length).toBeLessThanOrEqual(tool.limit);
        if (!tool.lineBreaks) expect(bio.text).not.toContain("\n");
      }
    }
  });

  it.each(FREE_TOOLS.map((tool) => [tool.slug, tool] as const))("%s is complete", (_slug, tool) => {
    expect(tool.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(FREE_TOOLS.filter((other) => other.slug === tool.slug)).toHaveLength(1);
    expect(tool.limit).toBeGreaterThanOrEqual(80);
    expect(tool.limitSource).toMatch(/^https:\/\//);
    expect(tool.description.length).toBeLessThanOrEqual(160);
    expect(tool.description).toMatch(/free/i);
    // The explainer is about 150 words.
    expect(explainerWords(tool)).toBeGreaterThanOrEqual(140);
    expect(explainerWords(tool)).toBeLessThanOrEqual(160);
    // Four questions, each with the real search it came from.
    expect(tool.faq).toHaveLength(4);
    for (const item of tool.faq) {
      expect(item.q).toMatch(/\?$/);
      expect(item.query.trim().length).toBeGreaterThan(5);
      expect(item.a.length).toBeGreaterThan(40);
    }
    expect(new Set(tool.faq.map((item) => item.query)).size).toBe(4);
    // Nothing left over from the template (its placeholders are words in capitals).
    const text = JSON.stringify(tool).replace(/https:\/\/[^"\s)]+/g, "");
    expect(text).not.toMatch(/\b(PLATFORM|FIELD|FIELDS|LIMIT|QUESTION|ANSWER|REAL SEARCH)\b/);
    // The limit the page promises is the one it states.
    expect(tool.intro).toContain(String(tool.limit));
  });

  it("keeps the template out of the list of pages", () => {
    expect(FREE_TOOLS).not.toContain(template);
    expect(template.faq).toHaveLength(4);
  });

  it("puts each tool in the sitemap, the Markdown pages and llms.txt", () => {
    for (const tool of FREE_TOOLS) {
      expect(PUBLIC_PATHS).toContain(toolPath(tool.slug));
      expect(publicPath(`${toolPath(tool.slug)}/`)).toBe(toolPath(tool.slug));
      expect(llmsText()).toContain(`- [${toolName(tool)}](https://www.postsocial.xyz${toolPath(tool.slug)}): ${tool.description}`);
    }
  });

  it("describes a tool to search engines as a free app with its four questions", () => {
    const tool = FREE_TOOLS[0];
    const graph = toolJsonLd(tool)["@graph"] as Record<string, unknown>[];
    expect(graph.map((node) => node["@type"])).toEqual(["WebApplication", "BreadcrumbList", "FAQPage", "Organization"]);
    expect(graph[0]).toMatchObject({ name: "Instagram bio generator", url: "https://www.postsocial.xyz/tools/instagram-bio-generator", isAccessibleForFree: true, offers: { price: "0" } });
    const questions = graph[2].mainEntity as { name: string; acceptedAnswer: { text: string } }[];
    expect(questions.map((item) => item.name)).toEqual(tool.faq.map((item) => item.q));
    // Answers are plain text there: a link keeps its words and loses its address.
    expect(questions[0].acceptedAnswer.text).toContain("according to Instagram's Help Center.");
    expect(questions[0].acceptedAnswer.text).not.toMatch(/\]\(|https:/);
  });
});
