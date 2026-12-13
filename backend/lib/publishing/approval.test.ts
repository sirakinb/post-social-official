import { describe, expect, it } from "vitest";
import { needsApproval } from "./service";

describe("who needs to approve", () => {
  it("never holds back the person's own posts from the web app", () => {
    for (const policy of ["confirm_each", "approve_after_draft", "autonomous"] as const) {
      expect(needsApproval("ui", policy, "instagram")).toBe(false);
      expect(needsApproval("ui", policy, "tiktok")).toBe(false);
    }
  });

  it("holds an AI's posts unless the account is autonomous", () => {
    expect(needsApproval("mcp", "confirm_each", "facebook")).toBe(true);
    expect(needsApproval("api", "approve_after_draft", "threads")).toBe(true);
    expect(needsApproval("mcp", "autonomous", "facebook")).toBe(false);
  });

  // YouTube's API policies want the person's express consent to each upload and the last
  // word on what is published (Google's review of 2026-12-11).
  it("always holds a post to YouTube from an AI agent or the API, whatever the account is set to", () => {
    for (const policy of ["confirm_each", "approve_after_draft", "autonomous"] as const) {
      expect(needsApproval("mcp", policy, "youtube")).toBe(true);
      expect(needsApproval("api", policy, "youtube")).toBe(true);
      // The person's own post from the web app is already their decision.
      expect(needsApproval("ui", policy, "youtube")).toBe(false);
    }
  });

  it("does not hold an AI's TikTok posts on autonomous accounts ", () => {
    expect(needsApproval("mcp", "autonomous", "tiktok")).toBe(false);
    expect(needsApproval("api", "confirm_each", "tiktok")).toBe(true);
  });
});
