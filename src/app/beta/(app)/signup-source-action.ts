"use server";

import { revalidatePath } from "next/cache";
import { callServer } from "@/lib/beta/workspace";
import { SKIPPED } from "../../../../backend/lib/signup-sources";

// "How did you hear about Post Social?", the box a new sign-up sees over the app: the choice
// (or Skip), and what was typed for Other or Another AI app. Saved once per person; either
// way the question doesn't come back.
export async function answerSignupSource(formData: FormData) {
  const skipped = formData.get("skip") !== null;
  const source = skipped ? SKIPPED : String(formData.get("source") ?? "");
  if (!source) return;
  await callServer("answer_signup_source", { source, detail: skipped ? undefined : String(formData.get("detail") ?? "") });
  revalidatePath("/beta", "layout");
}
