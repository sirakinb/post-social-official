// integrations/plugin-repo is the source of the public repo sirakinb/post-social-plugin, which
// marketplaces that read a Git repo point at (Grok Build, Cursor, the Gemini CLI gallery and the Hermes Marketplace today;
// npm run plugin:repo copies it over). The Claude plugin keeps its own repo and is not built from here.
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
const gemini = JSON.parse(read("gemini-extension.json"));
const portable = JSON.parse(read("plugin.json"));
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
    // One file for every marketplace: Hermes requires "$schema" and "type", Cursor's docs accept both.
    expect(mcp).toEqual({ $schema: "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json", mcpServers: { "post-social": { type: "streamable-http", url: MCP_URL } } });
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

  // Asked for by the Hermes Marketplace reviewer on 2026-12-27 (NousResearch/hermes-agent PR 176610).
  it("is used only when the person chooses Post Social, and names its operator", () => {
    const skill = read("skills/post-social/SKILL.md");
    expect(skill.match(/^description: .+$/m)![0]).toContain("Use only when the person names Post Social or has already chosen it");
    for (const file of ["skills/post-social/SKILL.md", "README.md"]) expect(read(file), file).toContain("made and operated by Pentridge Media LLC");
  });

  it("carries the same skill as the Antigravity plugin, so the two never drift apart", () => {
    expect(read("skills/post-social/SKILL.md")).toBe(readFileSync(path.join(root, "integrations/antigravity/skills/post-social/SKILL.md"), "utf8"));
  });

  it("has a README with install steps for each app, using the one address", () => {
    const readme = read("README.md");
    for (const heading of ["## Install", "### Grok Build (terminal)", "### Cursor and Grok Build's Agents Window", "### Gemini CLI", "### Hermes", "### Kiro", "### Grok on grok.com", "## What your agent can do with it", "## Privacy", "## Help", "## License"]) expect(readme).toContain(heading);
    expect(readme).toContain(`grok mcp add --transport http post-social ${MCP_URL}`);
    expect(readme).toContain(`gemini extensions install ${manifest.repository}`);
    expect(readme).toContain("/mcp auth post-social");
    // Kiro's one-click link carries the server settings as encoded JSON (kiro.dev/docs/mcp/share).
    const kiro = new URL(readme.match(/https:\/\/kiro\.dev\/launch\/mcp\/add[^)]+/)![0]);
    expect(kiro.searchParams.get("name")).toBe("post-social");
    expect(JSON.parse(kiro.searchParams.get("config")!)).toEqual({ url: MCP_URL });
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

// The Gemini CLI extension gallery (geminicli.com/extensions) has no application: a crawler lists
// any public repo that has gemini-extension.json at its root and the GitHub topic
// gemini-cli-extension. Rules read on 2026-12-06 from docs/extensions/reference.md and
// releasing.md in github.com/google-gemini/gemini-cli, and from its `extensions validate` command.
describe("plugin repo (Gemini CLI extension)", () => {
  it("has a manifest at the root with only fields Gemini CLI knows", () => {
    expect(files()).toContain("gemini-extension.json");
    const known = ["name", "version", "description", "mcpServers", "contextFileName", "excludeTools", "settings", "themes", "plan", "migratedTo"];
    for (const key of Object.keys(gemini)) expect(known, key).toContain(key);
    // Lowercase letters, numbers and dashes; it is also the folder Gemini CLI installs into.
    expect(gemini.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(gemini.name).toBe(manifest.name);
  });

  it("carries the same version and description as the other manifest", () => {
    expect(gemini.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(gemini.version).toBe(manifest.version);
    // The gallery shows this line.
    expect(gemini.description).toBe(manifest.description);
  });

  it("connects to the live server over HTTP and asks people for nothing", () => {
    // "url" with type "http" is the current spelling; "httpUrl" still works but is deprecated.
    expect(gemini.mcpServers).toEqual({ "post-social": { url: MCP_URL, type: "http" } });
    // Sign-in is OAuth: Gemini CLI registers itself with our server, so there is no key to ask for.
    expect(gemini.settings).toBeUndefined();
    // No context file is named, so none can be missing; the skill carries the instructions.
    expect(gemini.contextFileName).toBeUndefined();
    expect(existsSync(path.join(dir, "GEMINI.md"))).toBe(false);
  });

  it("adds nothing that runs on the person's computer", () => {
    // Gemini CLI loads these folders from an extension; ours has a server address and a skill only.
    for (const folder of ["hooks", "commands", "agents", "policies"]) expect(existsSync(path.join(dir, folder)), folder).toBe(false);
    expect(read("gemini-extension.json")).not.toMatch(/"command"|"args"|"env"|"headers"/);
  });
});

// The Hermes Marketplace (Nous Research) lists portable Agent Plugins pinned to one commit of the
// public repo. Rules read on 2026-12-25 from plugin-catalog/README.md in
// github.com/NousResearch/hermes-agent; `hermes plugins validate <checkout>` checks the same.
describe("plugin repo (Hermes Marketplace)", () => {
  it("has a portable manifest with only fields the format allows", () => {
    const known = ["$schema", "name", "version", "description", "author", "homepage", "repository", "license", "keywords", "extensions"];
    for (const key of Object.keys(portable)) expect(known, key).toContain(key);
    expect(portable.$schema).toBe("https://agent-plugins.org/schemas/1.0.0/plugin.schema.json");
  });

  it("says the same as the other manifests", () => {
    for (const key of ["name", "version", "description", "homepage", "repository", "license", "keywords"]) expect(portable[key], key).toEqual(manifest[key]);
  });

  it("has Hermes ask before our tools run, and tells people how to change that", () => {
    expect(portable.extensions).toEqual({ "com.nousresearch.hermes": { servers: { "post-social": { trust: "untrusted" } } } });
    expect(Object.keys(mcp.mcpServers)).toEqual(["post-social"]);
    // The whole entry, address included: an entry with only "trust" replaces the plugin's server
    // and leaves it with no address (seen in Hermes on 2026-12-25).
    expect(read("README.md")).toContain(`mcp_servers:\n  post-social:\n    url: "${MCP_URL}"\n    auth: oauth\n    trust: full\n`);
  });
});
