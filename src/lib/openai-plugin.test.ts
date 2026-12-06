// The package uploaded to OpenAI's plugin portal (integrations/openai, zipped by
// npm run plugin:openai). Checks the limits OpenAI's submission page sets, so a rejected
// upload is caught here instead of in the portal.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { operations } from "../../backend/lib/api/operations";
import { MCP_URL, SITE } from "./api-docs";

const root = path.resolve(__dirname, "../..");
const dir = path.join(root, "integrations/openai");
const plugin = JSON.parse(readFileSync(path.join(dir, "plugin.json"), "utf8"));
const mcp = JSON.parse(readFileSync(path.join(dir, "mcp.json"), "utf8"));
const openai = plugin.extensions["com.openai"];
const ui = openai.interface;

// WCAG contrast ratio between two #RRGGBB colours.
function contrast(a: string, b: string) {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("OpenAI plugin package", () => {
  it("has a valid name, version and keywords", () => {
    expect(plugin.$schema).toBe("https://agent-plugins.org/schemas/1.0.0/plugin.schema.json");
    expect(plugin.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(plugin.name.length).toBeLessThanOrEqual(64);
    expect(plugin.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(plugin.keywords.length).toBeLessThanOrEqual(25);
  });

  it("keeps the listing text within OpenAI's limits and rules", () => {
    expect(ui.displayName.length).toBeLessThanOrEqual(30);
    expect(ui.shortDescription.length).toBeLessThanOrEqual(30);
    expect(ui.longDescription.length).toBeLessThanOrEqual(4000);
    expect(ui.developerName.length).toBeLessThanOrEqual(80);
    // The exact category titles OpenAI's submission checklist accepts.
    const categories = ["Business & Operations", "Communication", "Creativity", "Data & Analytics", "Developer Tools", "Education & Research", "Entertainment", "Finance", "Healthcare", "Other", "Productivity", "Scientific Research", "Security", "Travel"];
    expect(categories).toContain(ui.category);
    // Capabilities are kinds of access, not feature names. No "Interactive": there is no in-chat UI.
    expect(ui.capabilities).toEqual(["Read", "Write"]);
    // Guidelines 1.3 and 5.1: no "MCP" or "Plugin" in the name, and no pricing, trials or offers.
    expect(ui.displayName).not.toMatch(/mcp|plugin/i);
    const listing = [ui.displayName, ui.shortDescription, ui.longDescription, ...ui.capabilities, ...ui.defaultPrompt].join(" ");
    expect(listing).not.toMatch(/\$|\bfree\b|\btrial\b|\bprice|\bpricing\b|\bdiscount|\bupgrade|\bsubscri/i);
  });

  it("offers up to 3 short, unique starter prompts", () => {
    expect(ui.defaultPrompt.length).toBeLessThanOrEqual(3);
    expect(new Set(ui.defaultPrompt).size).toBe(ui.defaultPrompt.length);
    for (const prompt of ui.defaultPrompt) {
      expect(prompt.length).toBeLessThanOrEqual(128);
      expect(prompt).not.toContain("@");
    }
  });

  it("links to pages that exist on the site", () => {
    const urls = [ui.websiteURL, ui.supportURL, ui.privacyPolicyURL, ui.termsOfServiceURL];
    for (const url of urls) {
      expect(url.startsWith(`${SITE}`), url).toBe(true);
      expect(url.length).toBeLessThanOrEqual(1024);
      const route = new URL(url).pathname.replace(/^\//, "");
      expect(existsSync(path.join(root, "src/app", route, "page.tsx")), url).toBe(true);
    }
  });

  it("uses brand colours with enough contrast", () => {
    expect(ui.brandColor).toMatch(/^#[0-9A-F]{6}$/i);
    expect(contrast(ui.brandColor, "#FFFFFF")).toBeGreaterThanOrEqual(2);
    expect(contrast(ui.brandColorDark, "#212121")).toBeGreaterThanOrEqual(2);
  });

  it("ships square icons of at least 48 pixels", () => {
    expect(ui.logo).toBe("./assets/logo.png");
    expect(ui.composerIcon).toBe("./assets/composer-icon.png");
    // npm run plugin:openai copies this icon in as both files.
    const png = readFileSync(path.join(root, "public/icons/icon-512.png"));
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
    expect(width).toBe(height);
    expect(width).toBeGreaterThanOrEqual(256); // listing logos need 256 or more; composer icons 48
    expect(width).toBeLessThanOrEqual(4096);
    expect(readFileSync(path.join(root, "scripts/openai-plugin-zip.sh"), "utf8")).toContain("public/icons/icon-512.png");
  });

  it("has exactly 5 positive and 3 negative test cases, naming real tools", () => {
    const { positive, negative } = openai.review.test_cases;
    expect(positive).toHaveLength(5);
    expect(negative).toHaveLength(3);
    const tools = new Set(operations.map((o) => o.name));
    for (const test of positive) {
      expect(test.description && test.prompt && test.expected_behavior).toBeTruthy();
      for (const name of test.tools_triggered.split(",").map((s: string) => s.trim())) expect(tools.has(name), name).toBe(true);
    }
    // Negative cases look like something Post Social might do but can't, and say which tools must not run.
    for (const test of negative) {
      expect(test.prompt).toBeTruthy();
      expect(test.description).toMatch(/Expected: /);
      expect(test.description).toMatch(/[Mm]ust not call/);
    }
    for (const prompt of openai.review.prompts) expect(prompt.length).toBeLessThanOrEqual(4000);
    expect(openai.review.prompts.length).toBeLessThanOrEqual(20);
  });

  it("describes the inbox tools and links the demo recording", () => {
    // The server offers inbox and comment-to-DM tools, so the listing has to say so.
    expect(ui.longDescription).toMatch(/comments and messages/);
    expect(ui.longDescription).toMatch(/comment-to-DM/);
    expect(openai.review.demo_recording_url).toMatch(/^https:\/\//);
  });

  it("is published everywhere and declares no commerce", () => {
    // An empty list removes country restrictions; leaving it out would not.
    expect(openai.publication.countries).toEqual([]);
    expect(openai.publication.release_notes).toBeTruthy();
    expect(openai.review.commerce).toBe(false);
  });

  it("keeps reviewer details and secrets out of the package", () => {
    const text = readFileSync(path.join(dir, "plugin.json"), "utf8") + readFileSync(path.join(dir, "mcp.json"), "utf8");
    for (const banned of ["test_credentials", "reviewer_instructions", "clientSecret", "clientId", "headers", '"apps"', '"hooks"']) expect(text).not.toContain(banned);
  });

  it("includes the onboarding skill", () => {
    const skill = readFileSync(path.join(dir, openai.onboardingSkill), "utf8");
    expect(skill).toMatch(/^---\nname: get-started\ndescription: .+\n---\n/);
    // Every tool the skill names exists.
    const tools = new Set(operations.map((o) => o.name));
    for (const name of skill.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? []) {
      if (["scheduled_at", "privacy_level"].includes(name)) continue;
      expect(tools.has(name), name).toBe(true);
    }
  });

  it("points at the live MCP server with OAuth sign-in", () => {
    expect(mcp.$schema).toBe("https://agent-plugins.org/schemas/1.0.0/mcp.schema.json");
    const servers = Object.values(mcp.mcpServers) as Array<Record<string, any>>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(servers).toHaveLength(1);
    expect(servers[0]).toMatchObject({ type: "streamable-http", url: MCP_URL });
    // Same sign-in settings OpenAI's Plugin Creator writes for this server; the scope is the one the server offers.
    expect(servers[0].extensions["com.openai"].auth).toEqual({ type: "oauth", client: { mode: "dcr" }, defaultScopes: ["posts"] });
  });
});
