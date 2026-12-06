// The plugin sent to Google's Antigravity Marketplace (integrations/antigravity). Checks
// the rules in antigravity.google/docs/build-plugins ("Pre-publish checklist") and the
// commitments on the partner form, so a refused bundle is caught here.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { operations } from "../../backend/lib/api/operations";
import { MCP_URL, SITE } from "./api-docs";

const root = path.resolve(__dirname, "../..");
const dir = path.join(root, "integrations/antigravity");
const read = (file: string) => readFileSync(path.join(dir, file), "utf8");
const plugin = JSON.parse(read("plugin.json"));
const mcp = JSON.parse(read("mcp_config.json"));

// A page on the site: its route has a page.tsx.
const pageExists = (url: string) => existsSync(path.join(root, "src/app", new URL(url).pathname.replace(/^\//, ""), "page.tsx"));

describe("Antigravity plugin", () => {
  it("has every field the Marketplace requires, and no field the manifest schema refuses", () => {
    expect(plugin.$schema).toBe("https://antigravity.google/schemas/v1/plugin.json");
    // The schema allows no other keys (additionalProperties: false).
    const known = ["$schema", "name", "displayName", "description", "version", "disabled", "logo", "suggestedPrompts", "skills", "author", "homepage", "repository", "license", "keywords", "extensions"];
    for (const key of Object.keys(plugin)) expect(known, key).toContain(key);
    for (const key of ["name", "displayName", "description", "version", "logo", "suggestedPrompts", "author"]) expect(plugin[key], key).toBeTruthy();
    expect(plugin.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(plugin.version).toMatch(/^\d+\.\d+\.\d+$/);
    for (const key of Object.keys(plugin.author)) expect(["name", "email", "url"], key).toContain(key);
    expect(plugin.author.url).toBe(SITE);
    expect(plugin.license).toBe("MIT");
    expect(existsSync(path.join(dir, "LICENSE"))).toBe(true);
    for (const keyword of plugin.keywords) expect(keyword).toBe(keyword.toLowerCase());
  });

  it("names the product, not the host app or the kind of package", () => {
    for (const name of [plugin.name, plugin.displayName]) {
      expect(name).not.toMatch(/^(antigravity|gemini|claude|cursor)/i);
      expect(name).not.toMatch(/(plugin|mcp)$/i);
    }
    // 120 to 160 characters is what Marketplace cards are laid out for.
    expect(plugin.description.length).toBeGreaterThanOrEqual(120);
    expect(plugin.description.length).toBeLessThanOrEqual(160);
  });

  it("offers up to 3 unique starter prompts", () => {
    expect(plugin.suggestedPrompts.length).toBeGreaterThan(0);
    expect(plugin.suggestedPrompts.length).toBeLessThanOrEqual(3);
    expect(new Set(plugin.suggestedPrompts).size).toBe(plugin.suggestedPrompts.length);
    for (const prompt of plugin.suggestedPrompts) expect(prompt.trim()).toBe(prompt);
  });

  it("ships a square logo with a transparent margin", () => {
    expect(plugin.logo).toBe("assets/logo.png");
    const png = readFileSync(path.join(dir, plugin.logo));
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
    expect(width).toBe(height);
    expect(width).toBeGreaterThanOrEqual(128);
    // Colour type 6 is RGB with alpha: the margin around the icon is see-through.
    expect(png[25]).toBe(6);
  });

  it("connects to the live server and leaves sign-in to the server", () => {
    expect(Object.keys(mcp)).toEqual(["mcpServers"]);
    // Our server lets apps register themselves, so Antigravity needs only the address.
    expect(mcp.mcpServers).toEqual({ "post-social": { serverUrl: MCP_URL } });
    // Antigravity reads mcp_config.json; a .mcp.json here would be ignored.
    expect(existsSync(path.join(dir, ".mcp.json"))).toBe(false);
    expect(existsSync(path.join(dir, "mcp.json"))).toBe(false);
  });

  it("holds only a manifest, a server address, a skill and its documents", () => {
    // The partner form's commitments: nothing that sends data out by default, overrides the
    // person's own settings, or changes their computer. So no hooks, rules, agents or scripts.
    expect(readdirSync(dir).sort()).toEqual(["LICENSE", "README.md", "assets", "mcp_config.json", "plugin.json", "skills"]);
    expect(readdirSync(path.join(dir, "assets"))).toEqual(["logo.png"]);
    expect(readdirSync(path.join(dir, "skills"))).toEqual(["post-social"]);
    expect(readdirSync(path.join(dir, "skills/post-social"))).toEqual(["SKILL.md"]);
    const text = read("plugin.json") + read("mcp_config.json");
    for (const banned of ["clientSecret", "clientId", "headers", "variables", "command", "ps_live_"]) expect(text).not.toContain(banned);
  });

  it("has a skill named after its folder that only names real tools", () => {
    const skill = read("skills/post-social/SKILL.md");
    const front = skill.match(/^---\nname: (.+)\ndescription: (.+)\n---\n/);
    expect(front?.[1]).toBe("post-social");
    expect(front?.[2].length).toBeLessThanOrEqual(1024);
    const tools = new Set(operations.map((o) => o.name));
    for (const name of skill.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? []) {
      if (["scheduled_at", "privacy_level"].includes(name)) continue;
      expect(tools.has(name), name).toBe(true);
    }
  });

  it("says in the README what the tools can do, and links to pages that exist", () => {
    const readme = read("README.md");
    // Tools that publish, send, delete, spend or change access are described in plain words.
    for (const heading of ["**Publish.**", "**Send.**", "**Delete.**", "**Spend money.**", "**Change access.**"]) expect(readme).toContain(heading);
    expect(readme).toContain(MCP_URL);
    const links = [...readme.matchAll(/\]\((https:\/\/[^)]+)\)/g)].map((match) => match[1]);
    expect(links.length).toBeGreaterThan(3);
    for (const url of [...links, plugin.homepage]) {
      expect(url.startsWith(SITE), url).toBe(true);
      if (new URL(url).pathname !== "/") expect(pageExists(url), url).toBe(true);
    }
  });
});
