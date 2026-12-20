"use client";

import { useState } from "react";

// The button on a skill's card and page: puts the skill's prompt on the clipboard, ready to
// paste into an AI agent. Nothing is sent anywhere.

const LOOKS = {
  // The page's main action, in the landing's lantern style.
  main: "lp-lantern inline-flex h-11 items-center rounded-full px-5 text-sm",
  // Beside other actions, on a card or above the prompt's text.
  quiet: "lp-glass inline-flex h-9 items-center rounded-full px-4 text-[13px] text-[#FAF6F0] transition hover:bg-white/10",
} as const;

export function CopyPrompt({ prompt, name, look = "main" }: { prompt: string; name: string; look?: keyof typeof LOOKS }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setState("copied");
    } catch {
      // Some browsers refuse without permission. The prompt is on the skill's page to select by hand.
      setState("failed");
    }
  }

  return (
    <button type="button" onClick={copy} aria-label={`Copy the ${name} prompt`} className={LOOKS[look]}>
      <span aria-live="polite">{state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy" : "Copy prompt"}</span>
    </button>
  );
}
