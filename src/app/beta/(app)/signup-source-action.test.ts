// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ sent: [] as Array<{ action: string; body: Record<string, unknown> }>, revalidated: [] as string[] }));
vi.mock("@/lib/beta/workspace", () => ({
  callServer: async (action: string, body: Record<string, unknown>) => {
    state.sent.push({ action, body });
    return { saved: true };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: (path: string, type?: string) => void state.revalidated.push(`${path} ${type}`) }));

import { answerSignupSource } from "./signup-source-action";

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

beforeEach(() => {
  state.sent.length = 0;
  state.revalidated.length = 0;
});

describe("answering how you heard about Post Social", () => {
  it("sends the choice and what was typed, then shows the app again without the question", async () => {
    await answerSignupSource(form({ source: "other", detail: "a podcast" }));
    expect(state.sent).toEqual([{ action: "answer_signup_source", body: { source: "other", detail: "a podcast" } }]);
    // The box sits in the app's frame, so the frame is what is read again.
    expect(state.revalidated).toEqual(["/beta layout"]);
  });

  it("sends a skip as a skip, whatever was picked", async () => {
    await answerSignupSource(form({ skip: "1", source: "tiktok", detail: "typed" }));
    expect(state.sent).toEqual([{ action: "answer_signup_source", body: { source: "skipped", detail: undefined } }]);
  });

  it("does nothing when Send arrives with no choice", async () => {
    await answerSignupSource(form({}));
    expect(state.sent).toEqual([]);
  });
});
