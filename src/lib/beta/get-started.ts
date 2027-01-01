// The three steps from sign-up to a first post, read from what the workspace already has.
// Shown on Accounts and as progress in the sidebar until all three are done (or hidden).

import { loadFrame } from "./workspace";

export type GetStarted = { account: boolean; ai: boolean; post: boolean };

export const GET_STARTED_HIDDEN_COOKIE = "ps-get-started-hidden";

export async function loadGetStarted(workspaceId: string): Promise<GetStarted> {
  return (await loadFrame(workspaceId))?.steps ?? { account: false, ai: false, post: false };
}

export function stepsDone(s: GetStarted): number {
  return Number(s.account) + Number(s.ai) + Number(s.post);
}
