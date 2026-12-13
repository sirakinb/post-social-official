import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AutomationForm } from "./automation-form";
import { createAutomation, type automationPosts } from "./actions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("./actions", () => ({
  automationPosts: vi.fn(),
  createAutomation: vi.fn(async () => ({ ok: true, data: { automation: { id: "a1" } } })),
  updateAutomation: vi.fn(),
}));
vi.mock("../../integrations/actions", () => ({ beehiivAutomations: vi.fn() }));

const accounts = [
  { id: "ig", platform: "instagram", handle: "maker", display_name: "Maker" },
  { id: "fb", platform: "facebook", handle: "Maker Page", display_name: "Maker Page" },
  { id: "th", platform: "threads", handle: "maker", display_name: "Maker" },
];
const noPosts = (async () => ({ ok: true as const, data: { posts: [], next_cursor: null, source: "live" as const } })) as unknown as typeof automationPosts;
const form = () => render(<AutomationForm workspaceId="w" accounts={accounts} backHref="/beta/inbox/automations" loadPosts={noPosts} />);
const startsWhen = () => screen.queryByLabelText("Starts when someone") as HTMLSelectElement | null;
const options = () => [...(startsWhen()?.options ?? [])].map((o) => o.value);

describe("what starts an automation", () => {
  beforeEach(() => vi.mocked(createAutomation).mockClear());

  it("starts from a comment by default, with the post and the public reply", () => {
    form();
    expect(startsWhen()?.value).toBe("comment");
    expect(screen.getByRole("heading", { name: "When someone comments" })).toBeInTheDocument();
    expect(screen.getByText("On")).toBeInTheDocument();
    expect(screen.getByLabelText(/Public reply/)).toBeInTheDocument();
  });

  it("offers each account the ways it can start: stories on Instagram, DMs on a Page too, comments only on Threads", async () => {
    form();
    expect(options()).toEqual(["comment", "dm", "story_reply", "story_mention"]);
    await userEvent.selectOptions(screen.getByLabelText("Account"), "fb");
    expect(options()).toEqual(["comment", "dm"]);
    await userEvent.selectOptions(screen.getByLabelText("Account"), "th");
    expect(startsWhen()).toBeNull();
  });

  it("from a DM there is no post and no public reply, and a keyword is needed", async () => {
    form();
    await userEvent.selectOptions(startsWhen()!, "dm");
    expect(screen.getByRole("heading", { name: "When someone sends you a DM" })).toBeInTheDocument();
    expect(screen.queryByText("On")).toBeNull();
    expect(screen.queryByLabelText(/Public reply/)).toBeNull();
    expect(screen.getByText("They DM you")).toBeInTheDocument(); // the preview follows
    await userEvent.type(screen.getByLabelText(/^Name/), "Link in DMs");
    await userEvent.type(screen.getByLabelText(/^Message/), "Here you go");
    await userEvent.click(screen.getByRole("button", { name: "Turn on automation" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Add a keyword");
    expect(createAutomation).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText(/^Keywords/), "link");
    await userEvent.click(screen.getByRole("button", { name: "Turn on automation" }));
    await waitFor(() => expect(createAutomation).toHaveBeenCalled());
    expect(vi.mocked(createAutomation).mock.calls[0][1]).toMatchObject({ account_id: "ig", trigger: "dm", keywords: ["link"], platform_post_id: null, comment_reply: null });
  });

  it("a story mention has no keywords to set, and saves with none", async () => {
    form();
    await userEvent.type(screen.getByLabelText(/^Keywords/), "guide"); // typed before changing their mind
    await userEvent.selectOptions(startsWhen()!, "story_mention");
    expect(screen.queryByLabelText(/^Keywords/)).toBeNull();
    expect(screen.getByText(/A mention has no words in it/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/^Name/), "Thanks for the mention");
    await userEvent.type(screen.getByLabelText(/^Message/), "Thank you!");
    await userEvent.click(screen.getByRole("button", { name: "Turn on automation" }));
    await waitFor(() => expect(createAutomation).toHaveBeenCalled());
    expect(vi.mocked(createAutomation).mock.calls[0][1]).toMatchObject({ trigger: "story_mention", keywords: [], exclude_keywords: [], platform_post_id: null, comment_reply: null });
  });

  it("an account that can't start that way falls back to a comment", async () => {
    form();
    await userEvent.selectOptions(startsWhen()!, "story_reply");
    expect(screen.getByRole("heading", { name: "When someone replies to your story" })).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Account"), "fb");
    expect(startsWhen()?.value).toBe("comment");
    expect(screen.getByRole("heading", { name: "When someone comments" })).toBeInTheDocument();
  });
});
