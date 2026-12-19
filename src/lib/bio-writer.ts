// Writes the bios for the free tool pages (/tools/...). It arranges the visitor's own answers
// into a few layouts and keeps each one inside the platform's character limit. It runs in the
// browser and calls nothing, so the tools work with no account.
//
// This is the one place the bios come from. When the product has its own text generator, call
// it from writeBios and the pages need no other change (then also remove the "nothing you type
// is sent anywhere" line in src/components/free-tools/bio-generator.tsx).

export type BioInput = {
  /** What the person or brand does. The only answer that is required. */
  role: string;
  audience?: string;
  proof?: string;
  action?: string;
  emoji?: boolean;
};

export type Bio = {
  /** The layout's name, shown above the bio. */
  style: string;
  text: string;
  /** Characters used, counted as explained at bioLength. */
  length: number;
  /** True when an answer was left out to stay inside the limit. */
  shortened: boolean;
};

/**
 * The longest each answer may be, in characters. Together they fit a 150-character bio in every
 * layout; on a platform with a shorter limit, answers are left out to fit (see TRIMS).
 */
export const BIO_FIELD_MAX = { role: 40, audience: 35, proof: 35, action: 30 } as const;

// Every character counts as one and every emoji as two. Platforms differ on how they count
// emoji, and two is the most any of them charges for a plain one, so a bio that fits here fits there.
const EMOJI = /\p{Extended_Pictographic}/u;
export const bioLength = (text: string) => [...text].reduce((total, character) => total + (EMOJI.test(character) ? 2 : 1), 0);

type Parts = { role: string; audience: string; proof: string; action: string };

const clean = (value: string | undefined, max: number) =>
  (value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?:)/u)
    .slice(0, max)
    .join("")
    .replace(/[\s.,;:|·]+$/, "");

const sentence = (text: string) => (/[!?]$/.test(text) ? text : `${text}.`);
const lines = (...items: string[]) => items.filter(Boolean).join("\n");
const roleFor = (p: Parts) => (p.audience ? `${p.role} for ${p.audience}` : p.role);
const mark = (emoji: boolean, symbol: string, text: string) => (text ? `${emoji ? `${symbol} ` : ""}${text}` : "");

// A layout returns null when the answer it is built around is missing. `br` is what goes between
// its parts: a line break, or " | " on a platform that shows the text on one line.
type Layout = { style: string; needsLines?: boolean; write: (p: Parts, emoji: boolean, br: string) => string | null };

const join = (br: string, ...items: string[]) => items.filter(Boolean).join(br);

const LAYOUTS: Layout[] = [
  { style: "Stacked lines", needsLines: true, write: (p, e) => lines(mark(e, "✨", p.role), mark(e, "🤝", p.audience && `For ${p.audience}`), mark(e, "🏆", p.proof), mark(e, "👇", p.action)) },
  { style: "One sentence each", write: (p) => [roleFor(p), p.proof, p.action].filter(Boolean).map(sentence).join(" ") },
  { style: "Divided", write: (p, e, br) => join(br, [mark(e && br !== "\n", "✨", p.role), p.audience, p.proof].filter(Boolean).join(" | "), mark(e, "👇", p.action)) },
  { style: "Proof first", write: (p, _e, br) => (p.proof ? join(br, p.proof, roleFor(p), p.action) : null) },
  { style: "Lowercase", write: (p, _e, br) => join(br === "\n" ? br : " · ", [p.role, p.audience, p.proof].filter(Boolean).join(" · "), p.action).toLowerCase() },
  { style: "Short", write: (p, _e, br) => (p.audience || p.proof ? join(br, p.role, p.action) : null) },
];

// What to leave out, in order, when a bio is too long: the emoji first, then the extra fact,
// then who it is for, then both.
const TRIMS: { emoji: boolean; drop: (keyof Parts)[] }[] = [
  { emoji: true, drop: [] },
  { emoji: false, drop: [] },
  { emoji: false, drop: ["proof"] },
  { emoji: false, drop: ["audience"] },
  { emoji: false, drop: ["proof", "audience"] },
  { emoji: false, drop: ["proof", "audience", "action"] },
];

/**
 * `lineBreaks: false` is for a platform that shows the text on one line (X's bio, LinkedIn's
 * headline): the parts are divided with " | " and the stacked layout is left out.
 */
export function writeBios(input: BioInput, limit: number, { lineBreaks = true }: { lineBreaks?: boolean } = {}): Bio[] {
  const br = lineBreaks ? "\n" : " | ";
  const parts: Parts = {
    role: clean(input.role, BIO_FIELD_MAX.role),
    audience: clean(input.audience, BIO_FIELD_MAX.audience).replace(/^for\s+/i, ""),
    proof: clean(input.proof, BIO_FIELD_MAX.proof),
    action: clean(input.action, BIO_FIELD_MAX.action),
  };
  if (!parts.role) return [];

  const bios: Bio[] = [];
  for (const layout of LAYOUTS) {
    if (layout.needsLines && !lineBreaks) continue;
    for (const trim of TRIMS) {
      if (trim.emoji && !input.emoji) continue;
      const kept = { ...parts };
      for (const key of trim.drop) kept[key] = "";
      const text = layout.write(kept, trim.emoji, br);
      // The layout's own answer was dropped: no shorter version of it makes sense.
      if (text === null) break;
      if (bioLength(text) > limit) continue;
      if (!bios.some((bio) => bio.text === text)) bios.push({ style: layout.style, text, length: bioLength(text), shortened: trim.drop.some((key) => parts[key] !== "") });
      break;
    }
  }
  return bios;
}
