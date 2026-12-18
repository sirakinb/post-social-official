"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { cn } from "@/lib/utils";
import { SIGNUP_ASKS, SIGNUP_DETAIL_MAX, SIGNUP_SOURCES } from "../../../backend/lib/signup-sources";

// One question for someone who just signed up: how they heard about Post Social. A box over
// the app, on whichever page they land on first: the choices, a text field that Other and
// Another AI app have to fill in, Send and Skip. Answered or skipped, it doesn't come back
// (the server remembers, on any device). Escape puts it away for now; it is asked again the
// next time the app loads.
function Buttons({ ready }: { ready: boolean }) {
  const { pending } = useFormStatus();
  return (
    <>
      {/* Skip sends no choice, so nothing is required for it. */}
      <button type="submit" name="skip" value="1" formNoValidate disabled={pending} data-attr="signup-source-skip" className="h-8 rounded-lg px-3 text-xs text-ps-subtle hover:text-ps-text disabled:opacity-50">
        Skip
      </button>
      <button type="submit" disabled={pending || !ready} data-attr="signup-source-send" className="h-8 rounded-lg bg-ps-plum px-3.5 text-[13px] font-medium text-ps-ground hover:bg-ps-plum-hover disabled:opacity-60">
        Send
      </button>
    </>
  );
}

export function SignupSourceQuestion({ answer }: { answer: (formData: FormData) => Promise<void> }) {
  const [source, setSource] = useState("");
  const [where, setWhere] = useState("");
  const [hidden, setHidden] = useState(false);
  const whereField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setHidden(true);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // A choice that asks for more (Other: where, Another AI app: which one) opens the field.
  const ask = SIGNUP_ASKS[source];
  // What was typed answered the last choice's question, so a new choice starts it empty.
  const pick = (choice: string) => {
    setSource(choice);
    setWhere("");
  };
  // Choosing one puts the cursor where they have to type.
  useEffect(() => {
    if (SIGNUP_ASKS[source]) whereField.current?.focus();
  }, [source]);

  if (hidden) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 px-4 py-[8vh]">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="signup-source-h"
        action={async (formData) => {
          await answer(formData);
          setHidden(true);
        }}
        className="w-full max-w-[440px] overflow-hidden rounded-2xl border border-ps-fg/10 bg-ps-dialog shadow-[0_24px_60px_rgba(0,0,0,0.55)]"
      >
        <div className="border-b border-ps-fg/[0.06] px-5 py-4">
          <h2 id="signup-source-h" className="m-0 text-[15px] font-medium">How did you hear about Post Social?</h2>
          <p className="m-0 mt-1 text-xs text-ps-subtle">Pick the one that fits best.</p>
        </div>
        <div className="flex flex-col gap-3 px-5 py-4">
          <div role="radiogroup" aria-labelledby="signup-source-h" className="grid grid-cols-2 gap-1.5">
            {SIGNUP_SOURCES.map((choice) => (
              <label
                key={choice.id}
                className={cn(
                  "flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[13px]",
                  source === choice.id ? "border-ps-plum bg-ps-plum/10 text-ps-text" : "border-ps-line-strong text-ps-muted hover:border-ps-fg/25 hover:text-ps-text",
                )}
              >
                <input type="radio" name="source" value={choice.id} required checked={source === choice.id} onChange={() => pick(choice.id)} className="h-3.5 w-3.5 flex-none accent-[rgb(var(--ps-plum))]" />
                {choice.label}
              </label>
            ))}
          </div>
          {ask && (
            <input
              ref={whereField}
              name="detail"
              required
              value={where}
              onChange={(event) => setWhere(event.target.value)}
              aria-label={ask.field}
              placeholder={ask.hint}
              maxLength={SIGNUP_DETAIL_MAX}
              autoComplete="off"
              className="h-9 w-full rounded-lg border border-ps-line-strong bg-ps-ground px-2.5 text-[13px] text-ps-text placeholder:text-ps-subtle"
            />
          )}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-ps-fg/[0.06] px-5 py-3">
          <Buttons ready={source !== "" && (!ask || where.trim() !== "")} />
        </div>
      </form>
    </div>
  );
}
