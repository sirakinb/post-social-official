// README.md at the repository root is what GitHub shows and what directories that list MCP
// servers read to describe Post Social. These checks keep it true as tools and folders change.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { operations } from "../../backend/lib/api/operations";
import { API_URL, MCP_URL, SITE } from "./api-docs";

const root = path.resolve(__dirname, "../..");
const readme = readFileSync(path.join(root, "README.md"), "utf8");
const server = JSON.parse(readFileSync(path.join(root, "server.json"), "utf8"));
const section = (title: string) => readme.split(`\n## ${title}\n`)[1]?.split("\n## ")[0] ?? "";

describe("README.md", () => {
  it("opens with the name and what Post Social does", () => {
    expect(readme).toMatch(/^# Post Social\n\nSchedule, publish and track social posts/);
    for (const platform of ["TikTok", "Instagram", "Facebook Pages", "Threads", "YouTube", "LinkedIn", "Bluesky", "X"]) {
      expect(readme.split("\n## ")[0], platform).toMatch(new RegExp(`\\b${platform}\\b`));
    }
  });

  it("gives the live addresses and the registry name", () => {
    expect(readme).toContain(SITE);
    expect(readme).toContain(MCP_URL);
    expect(readme).toContain(API_URL);
    expect(readme).toContain(server.name);
    expect(server.remotes[0].url).toBe(MCP_URL);
  });

  it("lists every tool once, and none that don't exist", () => {
    // Every operation, stats included: tools/list on the live server returned all 53 on 2026-12-07.
    // YouTube's channel tools are left out until they are offered to everyone: the server lists
    // them only where YOUTUBE_FULL_WORKSPACES is set, while Google reviews the permission.
    const tools = operations.filter((op) => !op.youtube).map((op) => op.name).sort();
    const listed = [...section("What your agent can do").matchAll(/`([a-z_]+)`/g)].map((m) => m[1]).sort();
    expect(listed).toEqual(tools);
    expect(readme).toContain(`The server offers ${tools.length} tools.`);
  });

  it("names only folders and files that exist", () => {
    const paths = [...readme.matchAll(/`((?:src|backend|worker|migrations|infra|cli|integrations|docs)\/[^`]*)`/g)].map((m) => m[1]);
    expect(paths.length).toBeGreaterThan(8);
    for (const p of paths) expect(existsSync(path.join(root, p)), p).toBe(true);
    // The parts people install are MIT, each with its own file; the README says which.
    for (const folder of ["cli", "integrations/plugin-repo", "integrations/antigravity"]) {
      expect(section("License"), folder).toContain(`\`${folder}/\``);
      expect(readFileSync(path.join(root, folder, "LICENSE"), "utf8"), folder).toMatch(/^MIT License\n\nCopyright \(c\) 2026 Pentridge Media LLC\n/);
    }
    expect(JSON.parse(readFileSync(path.join(root, "cli/package.json"), "utf8")).license).toBe("MIT");
    // No license file at the root: the rest of the repository is all rights reserved.
    expect(existsSync(path.join(root, "LICENSE"))).toBe(false);
    expect(section("License")).toContain("all rights reserved");
  });

  it("carries no keys and uses the house words", () => {
    expect(readme).not.toMatch(/ps_(live|test)_[A-Za-z0-9]|Bearer [A-Za-z0-9]{12,}|client_secret/);
    // "AI agent" or "AI app(s)", never "AI" on its own.
    expect(readme.match(/\bAI\b(?!\s+(agent|apps?)\b)/g)).toBeNull();
  });
});
