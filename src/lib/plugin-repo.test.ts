// integrations/plugin-repo is the source of the public repo sirakinb/post-social-plugin, which
// marketplaces that read a Git repo point at (Grok Build and Cursor today; npm run plugin:repo
// copies it over). The Claude plugin keeps its own repo and is not built from here.
// These checks follow the submission checklist at docs.grok.com/build/agents-window/reference/plugins
// (read 2026-12-05), so a rejected submission is caught here instead of in review.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { operations } from "../../backend/lib/api/operations";
import { MCP_URL, SITE } from "./api-docs";

const root = path.resolve(__dirname, "../..");
const dir = path.join(root, "integrations/plugin-repo");
const read = (file: string) => readFileSync(path.join(dir, file), "utf8");
const manifest = JSON.parse(read(".cursor-plugin/plugin.json"));
const mcp = JSON.parse(read("mcp.json"));
const sync = readFileSync(path.join(root, "scripts/plugin-repo-sync.sh"), "utf8");

// Every file under the folder, as paths relative to it.
function files(at = dir): string[] {
  return readdirSync(at).flatMap((name) => {
    const full = path.join(at, name);
    return statSync(full).isDirectory() ? files(full) : [path.relative(dir, full)];
  });
}

describe("plugin repo (Grok Build and Cursor)", () => {
  it("has a manifest with a valid name, version and listing details", () => {
    // Lowercase kebab-case, starting and ending with a letter or number.
    expect(manifest.name).toMatch(/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/);
    expect(manifest.name).toBe("post-social");
    // Cursor's plugin template (github.com/cursor/plugin-template) sets the name people see here.
    expect(manifest.displayName).toBe("Post Social");
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.description.length).toBeGreaterThan(40);
    expect(manifest.author.name).toBe("Post Social");
    expect(manifest.homepage).toBe(SITE);
    expect(manifest.license).toBe("MIT");
    expect(read("LICENSE")).toMatch(/^MIT License/);
  });

  it("names the neutral repo, never the Claude one", () => {
    expect(manifest.repository).toBe("https://github.com/sirakinb/post-social-plugin");
    // The README may link to the Claude plugin's repo; nothing else mentions it.
    for (const file of files().filter((f) => f !== "README.md")) expect(read(file), file).not.toContain("post-social-claude-plugin");
    expect(read("README.md")).toMatch(/^# Post Social plugin\n/);
  });

  it("uses only relative paths that exist once the files are copied over", () => {
    expect(manifest.logo).toBe("assets/logo.svg");
    // The copy script puts the site's icon there.
    expect(sync).toContain('cp "$root/public/post-social-icon.svg" "$target/assets/logo.svg"');
    expect(existsSync(path.join(root, "public/post-social-icon.svg"))).toBe(true);
    for (const value of Object.values(manifest)) {
      if (typeof value === "string") expect(value.startsWith("/") || value.includes(".."), value).toBe(false);
    }
  });

  it("points at the live MCP server and carries no keys", () => {
    expect(mcp).toEqual({ mcpServers: { "post-social": { url: MCP_URL } } });
    // Sign-in is OAuth, so the plugin declares no variables for people to fill in.
    expect(manifest.variables).toBeUndefined();
    for (const file of files()) expect(read(file), file).not.toMatch(/ps_live_[A-Za-z0-9]|Bearer [A-Za-z0-9]{12,}|client_secret/);
  });

  it("includes one skill whose tools all exist", () => {
    expect(files().filter((f) => f.endsWith("SKILL.md"))).toEqual(["skills/post-social/SKILL.md"]);
    const skill = read("skills/post-social/SKILL.md");
    expect(skill).toMatch(/^---\nname: post-social\ndescription: .+\n---\n/);
    const tools = new Set(operations.map((o) => o.name));
    for (const name of skill.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? []) {
      if (["scheduled_at", "privacy_level"].includes(name)) continue;
      expect(tools.has(name), name).toBe(true);
    }
  });

  it("carries the same skill as the Antigravity plugin, so the two never drift apart", () => {
    expect(read("skills/post-social/SKILL.md")).toBe(readFileSync(path.join(root, "integrations/antigravity/skills/post-social/SKILL.md"), "utf8"));
  });

  it("has a README with install steps for each app, using the one address", () => {
    const readme = read("README.md");
    for (const heading of ["## Install", "### Grok Build (terminal)", "### Cursor and Grok Build's Agents Window", "### Grok on grok.com", "## Privacy", "## Help", "## License"]) expect(readme).toContain(heading);
    expect(readme).toContain(`grok mcp add --transport http post-social ${MCP_URL}`);
    // Links to our site lead to pages that exist.
    for (const [, url] of readme.matchAll(/\]\((https:\/\/www\.postsocial\.xyz[^)]*)\)/g)) {
      const route = new URL(url).pathname.replace(/^\//, "");
      expect(existsSync(path.join(root, "src/app", route, "page.tsx")), url).toBe(true);
    }
  });

  it("copies every file in the folder, and refuses to write into the Claude plugin's repo", () => {
    for (const top of new Set(files().map((f) => f.split(path.sep)[0]))) expect(sync, top).toContain(`$src/${top}`);
    expect(sync).toContain("post-social-claude-plugin");
    expect(sync).toContain('[ -d "$target/.claude-plugin" ]');
    expect(sync).not.toMatch(/git .*\b(push|commit)\b/);
  });
});
