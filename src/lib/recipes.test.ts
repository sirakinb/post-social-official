// @vitest-environment node
import { describe, expect, it } from "vitest";
import { operations } from "../../backend/lib/api/operations";
import { RECIPE_TOOLS } from "./recipe-checks";
import { ALL_PLATFORMS, RECIPES, RECIPE_BY_SLUG, RECIPE_GOALS, RECIPE_LEVELS, RECIPE_PLATFORMS, RECIPE_SECTIONS, fillPrompt, findRecipes, goesLive, promptParts, recipeFields } from "./recipes";

const slugs = (list: { slug: string }[]) => list.map((recipe) => recipe.slug);
const TOOL_NAMES = new Set(operations.map((operation) => operation.name));

describe("the recipe list", () => {
  it("has 36 recipes: 12 beginner, then 12 intermediate, then 12 advanced", () => {
    expect(RECIPES).toHaveLength(36);
    expect(RECIPES.map((recipe) => recipe.level)).toEqual(RECIPE_LEVELS.flatMap((level) => Array<string>(12).fill(level)));
  });

  it("opens each level with the recipe a newcomer to it should try first", () => {
    expect(findRecipes({ level: "Beginner" })[0].slug).toBe("caption-options");
    expect(findRecipes({ level: "Intermediate" })[0].slug).toBe("one-video-three-platforms");
    expect(findRecipes({ level: "Advanced" })[0].slug).toBe("trial-reel-to-leads");
  });

  it("gives every recipe its own anchor, none the same as a section's", () => {
    const all = [...slugs(RECIPES), ...RECIPE_SECTIONS.map((section) => section.id)];
    expect(new Set(all).size).toBe(all.length);
    for (const slug of slugs(RECIPES)) expect(slug).toMatch(/^[a-z][a-z0-9-]+$/);
    expect(RECIPE_SECTIONS.map((section) => section.id)).toEqual(["beginner", "intermediate", "advanced", "walkthrough"]);
    expect(RECIPE_SECTIONS.at(-1)?.title).toBe("Reel walkthrough");
  });

  it("fills in every part of every recipe", () => {
    for (const recipe of RECIPES) {
      for (const text of [recipe.title, recipe.goal, recipe.action, recipe.needs, recipe.prompt, recipe.expect]) expect(text.trim().length, recipe.slug).toBeGreaterThan(3);
      expect(recipe.platforms.length, recipe.slug).toBeGreaterThan(0);
    }
  });

  it("says what sending each prompt does, in one of the labels the page explains", () => {
    const labels = new Set(RECIPES.map((recipe) => recipe.action));
    expect([...labels].sort()).toEqual(["Preview only", "Publishes now", "Read only", "Review first", "Saves a draft", "Saves drafts", "Schedules", "Upload link"]);
    expect(goesLive("Publishes now")).toBe(true);
    expect(goesLive("Schedules")).toBe(true);
    expect(goesLive("Review first")).toBe(false);
    // A prompt that publishes says so in what the reader needs or in the request itself.
    for (const recipe of RECIPES.filter((entry) => entry.action === "Publishes now")) expect(`${recipe.needs} ${recipe.prompt}`, recipe.slug).toMatch(/publish/i);
    // A prompt that waits for the reader asks the assistant to wait.
    for (const recipe of RECIPES.filter((entry) => entry.action === "Review first")) expect(recipe.prompt, recipe.slug).toMatch(/wait for my approval/i);
    // A prompt that changes nothing tells the assistant not to, unless it only asks a question.
    for (const recipe of RECIPES.filter((entry) => entry.action === "Preview only")) expect(recipe.prompt, recipe.slug).toMatch(/Don’t (save|post|send)/);
  });

  it("covers all eight platforms and lists them for the filter", () => {
    expect(RECIPE_PLATFORMS).toEqual(["Bluesky", "Facebook", "Instagram", "LinkedIn", "Threads", "TikTok", "X", "YouTube"]);
    expect(RECIPE_PLATFORMS).not.toContain(ALL_PLATFORMS);
    expect(RECIPE_GOALS).toEqual(["Analyze", "Automate", "Create", "Get started", "Inbox", "Media", "Publish", "Schedule", "Troubleshoot"]);
  });

  it("uses made-up details in every example: no real links or addresses", () => {
    for (const recipe of RECIPES) {
      for (const value of Object.values(recipe.example)) {
        for (const link of value.match(/https?:\/\/\S+/g) ?? []) expect(link, recipe.slug).toMatch(/^https:\/\/(example\.com\/|www\.instagram\.com\/reel\/EXAMPLE\/|www\.threads\.net\/@maplestreetcoffee\/post\/EXAMPLE)/);
        expect(value, recipe.slug).not.toMatch(/[\w.]+@[\w-]+\.\w+/);
      }
    }
  });
});

describe("a recipe's blanks", () => {
  it("have one made-up example each, in the order they appear", () => {
    for (const recipe of RECIPES) expect(Object.keys(recipe.example), recipe.slug).toEqual(recipeFields(recipe));
  });

  it("can be filled once and change everywhere they repeat", () => {
    const recipe = RECIPE_BY_SLUG.get("trial-reel-to-leads")!;
    expect(recipe.prompt.match(/\[word\]/g)).toHaveLength(2);
    expect(recipeFields(recipe).filter((field) => field === "word")).toHaveLength(1);
    const filled = fillPrompt(recipe, { word: "LATTE" });
    expect(filled).toContain("asks people to comment LATTE.");
    expect(filled).toContain("When someone comments just LATTE,");
    expect(filled).not.toContain("[word]");
  });

  it("keep their brackets when left empty, and the rest of the prompt is untouched", () => {
    const recipe = RECIPE_BY_SLUG.get("caption-options")!;
    expect(fillPrompt(recipe)).toBe(recipe.prompt);
    expect(fillPrompt(recipe, { readers: "" })).toBe(recipe.prompt);
    expect(fillPrompt(recipe, { readers: "early risers" })).toBe(recipe.prompt.replace("[readers]", "early risers"));
    expect(fillPrompt(recipe, { readers: "early risers" })).toContain("[what’s in the photo]");
  });

  it("are all filled in the example, which leaves no brackets behind", () => {
    for (const recipe of RECIPES) expect(fillPrompt(recipe, recipe.example), recipe.slug).not.toMatch(/\[[^\]]+\]/);
  });

  it("cut the prompt into pieces that put back together are the prompt, line breaks included", () => {
    for (const recipe of RECIPES) {
      const parts = promptParts(recipe);
      expect(parts.map((part) => ("text" in part ? part.text : `[${part.field}]`)).join(""), recipe.slug).toBe(recipe.prompt);
    }
    expect(RECIPE_BY_SLUG.get("four-winners")!.prompt).toContain("\n\n1. Use the original videos.");
  });

  it("leave three recipes ready to copy as written", () => {
    expect(slugs(RECIPES.filter((recipe) => !recipeFields(recipe).length))).toEqual(["connected-accounts", "upload-video", "find-media"]);
  });
});

describe("finding recipes", () => {
  it("returns everything, in page order, when nothing is asked", () => {
    expect(findRecipes()).toEqual(RECIPES);
    expect(findRecipes({ query: "   " })).toEqual(RECIPES);
  });

  it("searches titles, platforms, goals and the prompts themselves", () => {
    expect(slugs(findRecipes({ query: "captions" }))).toContain("caption-options");
    expect(slugs(findRecipes({ query: "bluesky" }))).toEqual(expect.arrayContaining(["publish-text", "short-text"]));
    expect(slugs(findRecipes({ query: "troubleshoot" }))).toEqual(["did-it-post", "partial-publish", "check-subscribers"]);
    expect(slugs(findRecipes({ query: "French press" }))).toEqual([]); // examples are not searched: they are made up
    expect(slugs(findRecipes({ query: "thumbnail" }))).toEqual(["youtube-video"]);
  });

  it("finds recipes by the words people use for them", () => {
    expect(slugs(findRecipes({ query: "comment to DM" }))).toEqual(expect.arrayContaining(["comment-to-dm", "trial-reel-to-leads"]));
    expect(slugs(findRecipes({ query: "trial reels" }))).toEqual(expect.arrayContaining(["trial-reel", "trial-reel-to-leads", "compare-trials"]));
    expect(slugs(findRecipes({ query: "newsletter" }))).toEqual(expect.arrayContaining(["check-subscribers", "trial-reel-to-leads"]));
    expect(slugs(findRecipes({ query: "Shorts" }))).toEqual(expect.arrayContaining(["one-video-three-platforms", "four-winners", "one-launch"]));
    expect(slugs(findRecipes({ query: "lead capture" }))).toEqual(expect.arrayContaining(["comment-to-dm", "trial-reel-to-leads"]));
    expect(slugs(findRecipes({ query: "cross-post" }))).toEqual(expect.arrayContaining(["one-video-three-platforms", "four-winners"]));
    expect(slugs(findRecipes({ query: "crossposting" }))).toEqual(["one-video-three-platforms", "four-winners"]);
  });

  it("ignores capitals and punctuation, and needs every word", () => {
    expect(findRecipes({ query: "WHAT'S GOING OUT" })).toEqual(findRecipes({ query: "what’s going out" }));
    expect(slugs(findRecipes({ query: "whats going out" }))).toEqual([]);
    expect(slugs(findRecipes({ query: "what’s going out" }))).toEqual(["calendar"]);
    expect(findRecipes({ query: "linkedin zzzz" })).toEqual([]);
  });

  it("filters by level, goal and platform, alone and together", () => {
    expect(findRecipes({ level: "Advanced" })).toHaveLength(12);
    expect(slugs(findRecipes({ goal: "Inbox" }))).toEqual(["unanswered", "reply-drafts", "questions-to-posts"]);
    expect(slugs(findRecipes({ level: "Intermediate", goal: "Automate" }))).toEqual(["comment-to-dm", "dm-keyword"]);
    expect(slugs(findRecipes({ level: "Advanced", goal: "Automate", platform: "Threads" }))).toEqual(["threads-reply"]);
    expect(findRecipes({ level: "Beginner", goal: "Automate" })).toEqual([]);
    expect(slugs(findRecipes({ level: "Advanced", query: "newsletter", platform: "Facebook" }))).toEqual(["check-subscribers"]);
  });

  it("keeps recipes for all platforms when one platform is chosen", () => {
    const linkedin = slugs(findRecipes({ platform: "LinkedIn" }));
    expect(linkedin).toEqual(expect.arrayContaining(["first-draft", "one-launch", "calendar", "weekly-brief"]));
    expect(linkedin).not.toContain("caption-options");
    for (const platform of RECIPE_PLATFORMS) expect(findRecipes({ platform }).length, platform).toBeGreaterThan(RECIPES.filter((recipe) => recipe.platforms.includes(ALL_PLATFORMS)).length);
  });

  it("can keep only saved recipes, with the other filters still applied", () => {
    const saved = new Set(["calendar", "weekly-brief", "not-a-recipe"]);
    expect(slugs(findRecipes({ saved }))).toEqual(["calendar", "weekly-brief"]);
    expect(slugs(findRecipes({ saved, level: "Advanced" }))).toEqual(["weekly-brief"]);
    expect(findRecipes({ saved: new Set() })).toEqual([]);
  });
});

describe("the recipes against what Post Social can do", () => {
  it("names the tools each recipe leans on, and every one of them is a real tool", () => {
    expect(Object.keys(RECIPE_TOOLS)).toEqual(slugs(RECIPES));
    for (const [slug, tools] of Object.entries(RECIPE_TOOLS)) for (const tool of tools) expect(TOOL_NAMES.has(tool), `${slug} leans on ${tool}`).toBe(true);
    // Writing captions needs no account and no tool.
    expect(RECIPE_TOOLS["caption-options"]).toEqual([]);
    for (const recipe of RECIPES.filter((entry) => entry.slug !== "caption-options")) expect(RECIPE_TOOLS[recipe.slug].length, recipe.slug).toBeGreaterThan(0);
  });

  it("never asks a read-only recipe to use a tool that changes something", () => {
    const changes = new Set(operations.filter((operation) => !operation.readOnly).map((operation) => operation.name));
    for (const recipe of RECIPES.filter((entry) => entry.action === "Read only")) {
      // Checking a post before sending it saves nothing, though the tool is not marked read-only.
      for (const tool of RECIPE_TOOLS[recipe.slug].filter((name) => name !== "validate_post")) expect(changes.has(tool), `${recipe.slug} is read only but leans on ${tool}`).toBe(false);
    }
  });

  it("keeps tool names out of what readers see", () => {
    for (const recipe of RECIPES) {
      const shown = [recipe.title, recipe.needs, recipe.prompt, recipe.expect, ...Object.values(recipe.example)].join(" ");
      for (const tool of TOOL_NAMES) expect(shown.includes(tool), `${recipe.slug} shows ${tool}`).toBe(false);
      expect(shown, recipe.slug).not.toMatch(/\b(MCP|API|endpoint|platform_post_id)\b/);
    }
  });

  it("only promises comments where customers have them", () => {
    // YouTube comments need a permission Post Social does not ask Google for, so recipes that
    // read comments do not list YouTube.
    for (const slug of ["unanswered", "questions-to-posts"]) expect(RECIPE_BY_SLUG.get(slug)!.platforms).toEqual(["Instagram", "Facebook", "Threads"]);
    expect(RECIPES.filter((recipe) => RECIPE_TOOLS[recipe.slug].includes("list_comments")).flatMap((recipe) => recipe.platforms)).not.toContain("YouTube");
  });

  it("keeps follow checks to Instagram, private messages off Threads and never promises reach", () => {
    for (const recipe of RECIPES.filter((entry) => /follow me|follow check/i.test(`${entry.prompt} ${entry.needs}`))) expect(recipe.platforms, recipe.slug).toEqual(["Instagram"]);
    for (const recipe of RECIPES.filter((entry) => entry.goal === "Automate" && entry.platforms.includes("Threads"))) expect(recipe.prompt, recipe.slug).toMatch(/Don’t send private messages/);
    for (const recipe of RECIPES) expect(`${recipe.prompt} ${recipe.expect}`, recipe.slug).not.toMatch(/guarantee|go viral|automatically share/i);
    // A Trial Reel stays under the creator's control.
    for (const recipe of RECIPES.filter((entry) => /as an Instagram Trial Reel|prepare an Instagram Trial Reel/.test(entry.prompt))) expect(recipe.prompt, recipe.slug).toContain("Keep automatic sharing off.");
  });

  it("turns an automatic reply on for one post only, never every post", () => {
    for (const slug of ["comment-to-dm", "threads-reply", "trial-reel-to-leads"]) expect(RECIPE_BY_SLUG.get(slug)!.prompt, slug).toMatch(/only for this post|for this post only|for this Reel alone/);
    expect(RECIPE_BY_SLUG.get("trial-reel-to-leads")!.prompt).toContain("Never apply this to all posts.");
  });
});
