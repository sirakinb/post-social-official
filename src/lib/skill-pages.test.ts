import { describe, expect, it } from "vitest";
import { template } from "@/content/skills/template";
import { llmsText } from "./api-docs";
import { PUBLIC_PATHS, publicPath } from "./public-pages";
import { promptWords, SKILL_PAGES, skillJsonLd, skillPage, skillPath, skillsJsonLd, skillWords } from "./skill-pages";

// Every skill page has to pass these, so a skill made from the template is checked the day it
// is added (docs/skill-pages.md).
describe("skill pages", () => {
  it("includes the AI micro drama skill", () => {
    expect(skillPage("ai-micro-drama")).toMatchObject({ name: "AI micro drama", title: "Make your own AI micro drama", category: "Video" });
    expect(skillPage("no-such-skill")).toBeNull();
  });

  it.each(SKILL_PAGES.map((skill) => [skill.slug, skill] as const))("%s is complete", (_slug, skill) => {
    expect(skill.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(SKILL_PAGES.filter((other) => other.slug === skill.slug)).toHaveLength(1);
    expect(skill.job).toMatch(/\.$/);
    expect(skill.description.length).toBeLessThanOrEqual(160);
    expect(skill.description).toMatch(/free/i);
    expect(Number.isNaN(Date.parse(skill.publishedAt))).toBe(false);
    expect(skill.publishedAt).toMatch(/[+-]\d\d:\d\d$|Z$/);
    // The prompt is complete in itself, and short enough to read before pasting.
    expect(promptWords(skill)).toBeGreaterThanOrEqual(300);
    expect(promptWords(skill)).toBeLessThanOrEqual(1200);
    // The page explains the skill at length: that is what search engines read.
    expect(skillWords(skill)).toBeGreaterThanOrEqual(600);
    const ids = skill.sections.map((section) => section.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const section of skill.sections) {
      expect(section.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(section.heading).toMatch(/\?$/);
      expect(section.blocks.length).toBeGreaterThan(0);
    }
    expect(ids).not.toContain("the-prompt");
    expect(ids).not.toContain("questions");
    // Four questions, each with the real search it came from.
    expect(skill.faq).toHaveLength(4);
    for (const item of skill.faq) {
      expect(item.q).toMatch(/\?$/);
      expect(item.query.trim().length).toBeGreaterThan(5);
      expect(item.a.length).toBeGreaterThan(40);
    }
    expect(new Set(skill.faq.map((item) => item.query)).size).toBe(4);
    // Nothing left over from the template (its placeholders are words in capitals).
    const { prompt, ...page } = skill;
    expect(JSON.stringify(page)).not.toMatch(/\b(SKILL NAME|SKILL-SLUG|CATEGORY|QUESTION \d|ANSWER \d|REAL SEARCH|THE PROMPT)\b/);
    expect(prompt).not.toBe(template.prompt);
  });

  it.each(SKILL_PAGES.map((skill) => [skill.slug, skill] as const))("%s keeps the person in charge and carries nothing private", (_slug, skill) => {
    // The rules every prompt keeps.
    expect(skill.prompt).toMatch(/Never spend money or post anything without my yes/);
    expect(skill.prompt).toMatch(/Never ask me to paste an API key/);
    expect(skill.prompt).toMatch(/written consent/);
    // No keys, addresses or IDs: the prompt is public and pasted as it is.
    expect(skill.prompt).not.toMatch(/https?:\/\/|sk-[A-Za-z0-9]{8,}|[A-Za-z0-9]{32,}|@[a-z0-9_]{3,}/);
    expect(JSON.stringify(skill)).not.toMatch(/\bAI-powered\b|trusted by|accounts are free|\d[\d,]* (users|creators|customers)/i);
  });

  it("keeps the template out of the list of skills", () => {
    expect(SKILL_PAGES).not.toContain(template);
    expect(template.faq).toHaveLength(4);
  });

  it("puts each skill, and the list, in the sitemap, the Markdown pages and llms.txt", () => {
    expect(PUBLIC_PATHS).toContain("/skills");
    expect(llmsText()).toContain("- [Skills for your AI agent](https://www.postsocial.xyz/skills): ");
    for (const skill of SKILL_PAGES) {
      expect(PUBLIC_PATHS).toContain(skillPath(skill.slug));
      expect(publicPath(`${skillPath(skill.slug)}/`)).toBe(skillPath(skill.slug));
      expect(llmsText()).toContain(`- [${skill.title}](https://www.postsocial.xyz${skillPath(skill.slug)}): ${skill.description}`);
    }
  });

  it("describes a skill and the list to search engines", () => {
    const skill = SKILL_PAGES[0];
    const graph = skillJsonLd(skill)["@graph"] as Record<string, unknown>[];
    expect(graph.map((node) => node["@type"])).toEqual(["TechArticle", "BreadcrumbList", "FAQPage", "Organization"]);
    expect(graph[0]).toMatchObject({ headline: "Make your own AI micro drama", url: "https://www.postsocial.xyz/skills/ai-micro-drama", isAccessibleForFree: true });
    expect((graph[2].mainEntity as { name: string }[]).map((item) => item.name)).toEqual(skill.faq.map((item) => item.q));
    const list = skillsJsonLd()["@graph"] as Record<string, unknown>[];
    expect(list.map((node) => node["@type"])).toEqual(["CollectionPage", "BreadcrumbList", "Organization"]);
    expect((list[0].mainEntity as { itemListElement: { url: string }[] }).itemListElement.map((item) => item.url)).toEqual(SKILL_PAGES.map((item) => `https://www.postsocial.xyz${skillPath(item.slug)}`));
  });
});
