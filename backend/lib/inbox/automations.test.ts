import { describe, expect, it } from "vitest";
import { cleanValues, type Automation } from "./automations";
import { triggersFor } from "./match";

// What may be saved for each way an automation can start.
describe("an automation's trigger", () => {
  const base = { name: "Guide", dm_message: "Here you go" };

  it("starts from a comment unless told otherwise, as every automation did before", () => {
    expect(cleanValues({ ...base, keywords: ["Guide"], platform_post_id: "179_1", comment_reply: "Sent you a DM" }, "instagram")).toMatchObject({
      trigger: "comment", keywords: ["guide"], platform_post_id: "179_1", comment_reply: "Sent you a DM",
    });
    expect(() => cleanValues({ ...base, trigger: "reel_view" }, "instagram")).toThrow(/trigger must be one of: comment, dm, story_reply, story_mention/);
  });

  it("offers each platform the triggers it can receive", () => {
    expect(triggersFor("instagram")).toEqual(["comment", "dm", "story_reply", "story_mention"]);
    expect(triggersFor("facebook")).toEqual(["comment", "dm"]);
    expect(triggersFor("threads")).toEqual(["comment"]);
  });

  it("a DM automation needs a keyword, and has no post and no public reply", () => {
    expect(cleanValues({ ...base, trigger: "dm", keywords: ["LINK"] }, "instagram")).toMatchObject({ trigger: "dm", keywords: ["link"], platform_post_id: null, comment_reply: null, comment_reply_variations: [] });
    expect(cleanValues({ ...base, trigger: "dm", keywords: ["LINK"] }, "facebook")).toMatchObject({ trigger: "dm" });
    expect(() => cleanValues({ ...base, trigger: "dm" }, "instagram")).toThrow(/at least one keyword/);
    expect(() => cleanValues({ ...base, trigger: "dm", keywords: ["link"], platform_post_id: "179_1" }, "instagram")).toThrow(/isn't tied to a post/);
    expect(() => cleanValues({ ...base, trigger: "dm", keywords: ["link"], comment_reply: "Sent!" }, "instagram")).toThrow(/no comment to reply under/);
    // What the web form sends for the fields it hides is fine.
    expect(cleanValues({ ...base, trigger: "dm", keywords: ["link"], platform_post_id: null, comment_reply: null, comment_reply_variations: [] }, "instagram")).toMatchObject({ trigger: "dm" });
  });

  it("story triggers are Instagram's; a reply may have keywords, a mention can't", () => {
    expect(cleanValues({ ...base, trigger: "story_reply" }, "instagram")).toMatchObject({ trigger: "story_reply", keywords: [] });
    expect(cleanValues({ ...base, trigger: "story_reply", keywords: ["guide"], exclude_keywords: ["stop"] }, "instagram")).toMatchObject({ keywords: ["guide"], exclude_keywords: ["stop"] });
    expect(cleanValues({ ...base, trigger: "story_mention" }, "instagram")).toMatchObject({ trigger: "story_mention", keywords: [], exclude_keywords: [] });
    expect(() => cleanValues({ ...base, trigger: "story_mention", keywords: ["guide"] }, "instagram")).toThrow(/without any text/);
    for (const trigger of ["story_reply", "story_mention"]) expect(() => cleanValues({ ...base, trigger }, "facebook")).toThrow(/Instagram only/);
  });

  it("Threads has no DMs, so nothing there can start from a message", () => {
    expect(() => cleanValues({ name: "Guide", comment_reply: "Here it is", trigger: "dm", keywords: ["guide"] }, "threads")).toThrow(/can only start from a comment/);
    expect(cleanValues({ name: "Guide", comment_reply: "Here it is" }, "threads")).toMatchObject({ trigger: "comment" });
  });

  it("changing a comment automation to a message one drops its post and public reply, and keeps the rest", () => {
    const before = {
      ...cleanValues({ ...base, keywords: ["guide"], platform_post_id: "179_1", comment_reply: "Sent you a DM", comment_reply_variations: ["Check your DMs"], collect_email: true }, "instagram"),
      id: "a1", workspace_id: "w1", connected_account_id: "acc", post_id: "p1", is_active: true, created_at: "", updated_at: "",
    } as Automation;
    expect(cleanValues({ trigger: "dm" }, "instagram", before)).toMatchObject({
      trigger: "dm", keywords: ["guide"], platform_post_id: null, comment_reply: null, comment_reply_variations: [], dm_message: "Here you go", collect_email: true,
    });
    // Other edits leave the trigger as it was.
    const dm = { ...before, ...cleanValues({ trigger: "dm" }, "instagram", before) } as Automation;
    expect(cleanValues({ name: "Renamed" }, "instagram", dm)).toMatchObject({ trigger: "dm", name: "Renamed", keywords: ["guide"] });
    expect(() => cleanValues({ keywords: [] }, "instagram", dm)).toThrow(/at least one keyword/);
    expect(() => cleanValues({ trigger: "story_mention" }, "instagram", dm)).not.toThrow(); // its old keywords are dropped, not refused
    expect(cleanValues({ trigger: "story_mention" }, "instagram", dm)).toMatchObject({ keywords: [] });
  });
});
