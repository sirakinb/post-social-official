"use client";

import { useRef, useState } from "react";
import { BIO_FIELD_MAX, writeBios, type Bio } from "@/lib/bio-writer";
import type { FreeTool } from "@/lib/free-tools";

// The tool on a free tool page (/tools/...): four short answers in, a set of bios out, each
// inside the platform's limit with a button to copy it. No account and no request to a server.

const FIELDS = [
  { name: "role", label: "What you do", placeholder: "Wedding photographer", required: true },
  { name: "audience", label: "Who it's for", placeholder: "couples in Austin", required: false },
  { name: "proof", label: "One thing worth knowing", placeholder: "200+ weddings since 2019", required: false },
  { name: "action", label: "What people should do next", placeholder: "Book a free call below", required: false },
] as const;

const INPUT = "mt-1.5 block h-11 w-full rounded-xl border border-white/[0.12] bg-white/[0.04] px-3.5 text-[15px] text-[#FAF6F0] placeholder:text-[#FAF6F0]/30 focus:border-[#9B6CFF] focus:outline-none";

type Props = Pick<FreeTool, "field" | "limit" | "lineBreaks" | "boxes"> & {
  /** The tool's name, "Instagram bio generator": what a screen reader calls the form. */
  name: string;
};

export function BioGenerator({ name, field, limit, lineBreaks, boxes }: Props) {
  const [bios, setBios] = useState<Bio[] | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const results = useRef<HTMLDivElement>(null);

  function generate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const answer = (name: string) => String(form.get(name) ?? "");
    setBios(writeBios({ role: answer("role"), audience: answer("audience"), proof: answer("proof"), action: answer("action"), emoji: form.get("emoji") === "on" }, limit, { lineBreaks }));
    setCopied(null);
    // On a phone the results start below the screen: bring them into view.
    requestAnimationFrame(() => results.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }));
  }

  async function copy(bio: Bio) {
    try {
      await navigator.clipboard.writeText(bio.text);
      setCopied(bio.style);
    } catch {
      // Some browsers refuse without permission. The text can still be selected and copied by hand.
      setCopied(null);
    }
  }

  return (
    <div>
      <form onSubmit={generate} className="lp-card p-5 md:p-6" aria-label={name}>
        <div className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map((item) => (
            <label key={item.name} className="block text-sm text-[#FAF6F0]/75">
              {boxes?.[item.name]?.label ?? item.label}
              {!item.required && <span className="text-[#FAF6F0]/40"> (optional)</span>}
              <input name={item.name} type="text" required={item.required} maxLength={BIO_FIELD_MAX[item.name]} placeholder={boxes?.[item.name]?.placeholder ?? item.placeholder} autoComplete="off" className={INPUT} />
            </label>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <label className="inline-flex items-center gap-2.5 text-sm text-[#FAF6F0]/75">
            <input name="emoji" type="checkbox" className="size-4 accent-[#9B6CFF]" />
            Add emoji
          </label>
          <button type="submit" className="inline-flex h-11 items-center rounded-full bg-[#9B6CFF] px-5 text-sm font-medium text-white transition hover:bg-[#AD86FF]">
            Write my {field}s
          </button>
        </div>
        <p className="mt-4 text-[13px] leading-relaxed text-[#FAF6F0]/45">Runs in your browser. Nothing you type is sent anywhere.</p>
      </form>

      <div ref={results} aria-live="polite" className="scroll-mt-6">
        {bios && bios.length === 0 && <p className="mt-6 text-[15px] text-[#FAF6F0]/65">Say what you do first, then try again.</p>}
        {bios && bios.length > 0 && (
          <>
            <h2 className="mt-10 text-lg font-medium tracking-[-0.01em]">Your {field}s</h2>
            <p className="mt-1 text-sm text-[#FAF6F0]/50">Each one fits in {limit} characters. Fill in more boxes to get more versions.</p>
            <ol className="mt-5 space-y-3">
              {bios.map((bio) => (
                <li key={bio.style} className="lp-card p-5">
                  <div className="flex items-start justify-between gap-4">
                    <p className="lp-label">{bio.style}</p>
                    <button type="button" onClick={() => copy(bio)} aria-label={`Copy the ${bio.style} ${field}`} className="lp-glass -mt-1 inline-flex h-8 flex-none items-center rounded-full px-3.5 text-[13px] text-[#FAF6F0] transition hover:bg-white/10">
                      {copied === bio.style ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <p className="mt-3 whitespace-pre-line text-[16px] leading-relaxed text-[#FAF6F0] [overflow-wrap:anywhere]">{bio.text}</p>
                  <p className="mt-3 text-[13px] text-[#FAF6F0]/45">
                    {bio.length} of {limit} characters{bio.shortened ? ". Shortened to fit." : ""}
                  </p>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </div>
  );
}
