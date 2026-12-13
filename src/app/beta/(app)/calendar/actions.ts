"use server";

import { revalidatePath } from "next/cache";
import { callPosts } from "../create/actions";

// Move, cancel or retry a post from the calendar or the logs (the same posts function AIs use).
export async function reschedule(postId: string, scheduledAt: string) {
  const r = await callPosts("reschedule", { post_id: postId, scheduled_at: scheduledAt });
  if (r.ok) revalidatePath("/beta/calendar");
  return r;
}

// The person's OK for a post that was waiting for it (one an AI agent prepared for YouTube,
// say): it is scheduled, or goes out now when it has no time or its time has passed.
export async function approve(postId: string) {
  const r = await callPosts("approve", { post_id: postId });
  if (r.ok) {
    revalidatePath("/beta/calendar");
    revalidatePath("/beta", "layout");
  }
  return r;
}

// The person's OK for every waiting post listed on their screen, one after the other. Only the
// posts they were shown are approved (the ids come from that list), never "whatever is waiting".
export async function approveAll(postIds: string[]): Promise<{ ok: boolean; approved: number; error?: string }> {
  const ids = [...new Set(postIds)].slice(0, 50);
  let approved = 0;
  let error: string | undefined;
  for (const id of ids) {
    const r = await callPosts("approve", { post_id: id });
    if (r.ok) approved += 1;
    else error ??= r.error;
  }
  if (approved) {
    revalidatePath("/beta/calendar");
    revalidatePath("/beta", "layout");
  }
  const failed = ids.length - approved;
  if (!failed) return { ok: true, approved };
  return { ok: false, approved, error: `${approved ? `${approved} approved. ` : ""}${failed} couldn't be approved${error ? `: ${error}` : "."}` };
}

export async function cancel(postId: string) {
  const r = await callPosts("cancel", { post_id: postId });
  if (r.ok) revalidatePath("/beta/calendar");
  return r;
}

// A failed account of a post: send it again, or record that it's live anyway.
export async function retry(postId: string, accountId: string, startOver = false) {
  const r = await callPosts("retry", { post_id: postId, account_id: accountId, start_over: startOver });
  if (r.ok) {
    revalidatePath("/beta/calendar");
    revalidatePath("/beta/activity");
  }
  return r;
}

export async function markPublished(postId: string, accountId: string) {
  const r = await callPosts("mark_published", { post_id: postId, account_id: accountId });
  if (r.ok) {
    revalidatePath("/beta/calendar");
    revalidatePath("/beta/activity");
  }
  return r;
}
