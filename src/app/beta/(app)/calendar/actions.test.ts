import { beforeEach, describe, expect, it, vi } from "vitest";

const callPosts = vi.fn();
const revalidatePath = vi.fn();
vi.mock("../create/actions", () => ({ callPosts: (...args: unknown[]) => callPosts(...args) }));
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));

beforeEach(() => {
  callPosts.mockReset();
  revalidatePath.mockReset();
});

describe("approveAll", () => {
  it("approves each listed post once, as the person's own approval of that post", async () => {
    callPosts.mockResolvedValue({ ok: true });
    const { approveAll } = await import("./actions");
    expect(await approveAll(["a", "b", "a"])).toEqual({ ok: true, approved: 2 });
    expect(callPosts.mock.calls).toEqual([
      ["approve", { post_id: "a" }],
      ["approve", { post_id: "b" }],
    ]);
    expect(revalidatePath).toHaveBeenCalledWith("/beta/calendar");
    expect(revalidatePath).toHaveBeenCalledWith("/beta", "layout");
  });

  it("carries on past a post that can't be approved and says how many went through", async () => {
    callPosts.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, error: "This post has no video." }).mockResolvedValueOnce({ ok: true });
    const { approveAll } = await import("./actions");
    expect(await approveAll(["a", "b", "c"])).toEqual({ ok: false, approved: 2, error: "2 approved. 1 couldn't be approved: This post has no video." });
    expect(callPosts).toHaveBeenCalledTimes(3);
  });

  it("changes nothing on screen when none could be approved, and never takes more than 50 at once", async () => {
    callPosts.mockResolvedValue({ ok: false, error: "Your session ended. Sign in again." });
    const { approveAll } = await import("./actions");
    const r = await approveAll(Array.from({ length: 60 }, (_, i) => `p${i}`));
    expect(r).toEqual({ ok: false, approved: 0, error: "50 couldn't be approved: Your session ended. Sign in again." });
    expect(callPosts).toHaveBeenCalledTimes(50);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
