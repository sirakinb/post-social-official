import { existsSync, readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { mcpServerCard } from "./mcp-server-card";

// server.json is what `mcp-publisher publish` sends to the official MCP Registry
// (registry.modelcontextprotocol.io). It is plain JSON the tool reads from the repo root, so it
// can't import our constants: these tests keep it in step with what the server itself reports.
const root = path.resolve(__dirname, "../..");
const listing = JSON.parse(readFileSync(path.join(root, "server.json"), "utf8"));
const card = mcpServerCard();

describe("server.json (official MCP Registry listing)", () => {
  it("names the same server, version and site as the server card", () => {
    expect(listing.name).toBe(card.name);
    expect(listing.title).toBe(card.title);
    expect(listing.version).toBe(card.version);
    expect(listing.websiteUrl).toBe(card.websiteUrl);
  });

  it("points at the live MCP address and nothing else", () => {
    expect(listing.remotes).toEqual([{ type: "streamable-http", url: card.endpoint }]);
    expect(listing.packages).toBeUndefined();
  });

  it("stays inside the registry's limits", () => {
    expect(listing.$schema).toBe("https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json");
    expect(listing.name).toMatch(/^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/);
    expect(listing.description.length).toBeGreaterThan(0);
    expect(listing.description.length).toBeLessThanOrEqual(100);
    expect(listing.title.length).toBeLessThanOrEqual(100);
    // A version is published once; ranges are refused.
    expect(listing.version).toMatch(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/);
  });

  it("uses our domain's name, which the TXT record on postsocial.xyz lets us publish under", () => {
    expect(listing.name.startsWith("xyz.postsocial/")).toBe(true);
  });

  it("links the public source repository, by address and by GitHub's own id for it", () => {
    // The id stays the same if the repository is renamed and changes if it is deleted and
    // made again under the same name, which is what lets a directory spot an impostor.
    expect(listing.repository).toEqual({
      url: "https://github.com/sirakinb/post-social-official",
      source: "github",
      id: "1394110583",
    });
  });

  it("lists icons that are files on our own site", () => {
    expect(listing.icons.length).toBeGreaterThan(0);
    for (const icon of listing.icons) {
      expect(icon.src.startsWith(`${card.websiteUrl}/`)).toBe(true);
      expect(existsSync(path.join(root, "public", icon.src.slice(card.websiteUrl.length + 1)))).toBe(true);
    }
  });
});
