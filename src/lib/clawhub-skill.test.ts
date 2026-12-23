// integrations/clawhub/post-social is the skill published on ClawHub (clawhub.ai), where
// OpenClaw users find skills. A skill there stands alone, so it carries the connect steps and
// says what the tools can do; the rest is the shared skill. Rules read on 2026-12-23 from
// docs/skill-format.md and docs/publishing.md in github.com/openclaw/clawhub.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { operations } from "../../backend/lib/api/operations";
import { MCP_URL } from "./api-docs";

const root = path.resolve(__dirname, "../..");
const dir = path.join(root, "integrations/clawhub/post-social");
const skill = readFileSync(path.join(dir, "SKILL.md"), "utf8");
const shared = readFileSync(path.join(root, "integrations/plugin-repo/skills/post-social/SKILL.md"), "utf8");
const from = (text: string) => text.slice(text.indexOf("## First call"));

describe("ClawHub skill", () => {
  it("is one file, named after its folder, with the shared description", () => {
    expect(readdirSync(dir)).toEqual(["SKILL.md"]);
    expect(skill).toMatch(/^---\nname: post-social\ndescription: .+\n/);
    expect(skill.match(/^description: .+$/m)?.[0]).toBe(shared.match(/^description: .+$/m)?.[0]);
  });

  it("gives the same instructions as the shared skill", () => {
    expect(from(shared)).toMatch(/^## First call/);
    expect(from(skill)).toBe(from(shared));
  });

  it("connects to the live server the way our docs say, with no keys", () => {
    const docs = readFileSync(path.join(root, "src/app/docs/connect/page.tsx"), "utf8");
    expect(skill).toContain(`openclaw mcp add post-social --url ${MCP_URL} --transport streamable-http --auth oauth`);
    expect(docs).toContain("--transport streamable-http --auth oauth");
    expect(skill).toContain("openclaw mcp login post-social");
    expect(skill).not.toMatch(/ps_live_|Bearer |client_secret/);
  });

  it("names only tools that exist", () => {
    const tools = new Set(operations.map((o) => o.name));
    for (const name of skill.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? []) {
      if (["scheduled_at", "privacy_level"].includes(name)) continue;
      expect(tools.has(name), name).toBe(true);
    }
  });

  it("claims no licence of its own: ClawHub publishes every skill under MIT-0", () => {
    expect(skill).not.toMatch(/licen[cs]e/i);
  });
});
