import { describe, expect, it } from "vitest";
import { VIDEO_COVERS_HELP, operations } from "../../backend/lib/api/operations";
import { documentedOperations, llmsText } from "./api-docs";

describe("llms.txt video covers", () => {
  it("has a Video covers section with the same text the API gives AI apps", () => {
    const text = llmsText();
    expect(text).toContain("## Video covers");
    expect(text).toContain(VIDEO_COVERS_HELP);
    expect(VIDEO_COVERS_HELP).toMatch(/cover_media_id/);
    expect(VIDEO_COVERS_HELP).toMatch(/cover_time_ms/);
    expect(VIDEO_COVERS_HELP).toMatch(/TikTok direct posts take a frame only/);
  });
});

// Meta Muse reads each tool's level from our documentation (its guidelines, 5.4 and 5.6).
describe("read, write and sensitive write in the docs", () => {
  it("gives every documented tool a level, and says it in llms.txt", () => {
    const ops = documentedOperations();
    for (const op of ops) expect(["read", "write", "sensitive write"], op.name).toContain(op.access);
    const text = llmsText();
    expect(text).toContain("- list_posts (GET /api/v1/posts; read):");
    expect(text).toContain("- create_post (POST /api/v1/posts; sensitive write):");
    expect(text).toContain("- delete_media (");
    expect(text).toMatch(/- delete_media \([^)]*; write\):/);
    expect(text).toContain("posts.read");
  });
});

// The Inbox has been open to everyone since November 21, 2026, and the server offers its tools.
// The website has no Inbox switch of its own, so the docs must list them without one.
describe("Inbox tools in the docs", () => {
  const inboxTools = operations.filter((op) => op.inbox).map((op) => op.name);

  it("documents every comment, DM, contact and automation tool", () => {
    expect(inboxTools.length).toBeGreaterThan(10);
    const documented = documentedOperations().map((op) => op.name);
    for (const name of inboxTools) expect(documented, name).toContain(name);
  });

  it("gives them their level in llms.txt, the sending ones as sensitive write", () => {
    const text = llmsText();
    expect(text).toMatch(/- list_comments \([^)]*; read\):/);
    expect(text).toMatch(/- update_contact \([^)]*; write\):/);
    for (const name of ["send_message", "reply_to_comment", "dm_commenter", "hide_comment", "delete_comment", "create_automation", "update_automation"]) {
      expect(text, name).toMatch(new RegExp(`- ${name} \\([^)]*; sensitive write\\):`));
    }
    expect(text).toContain("## Comments, DMs and automations");
  });
});
