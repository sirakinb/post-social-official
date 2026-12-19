# Free tool pages

Free tools live at `/tools/<slug>`. They work with no account and are made to be found in
search. There are six: bio generators for Instagram, TikTok, X, Threads and Bluesky, and a
headline generator for LinkedIn.

Every page has the same four parts, in this order:

1. The tool.
2. An explainer of about 150 words.
3. Four questions, each taken from a real search.
4. One call to action, to schedule posts in Post Social.

A page is one file of content. The layout, the tool, the sitemap entry, the Markdown version,
the line in `llms.txt`, the data search engines read and its card on the list at `/tools` are
all built from that file. The footer of the public site links to `/tools`.

## Add a page for another platform

1. Copy `src/content/free-tools/template.ts` to `src/content/free-tools/<slug>.ts`, for example
   `tiktok-bio-generator.ts`. Rename the export to match (`tiktokBioGenerator`).
2. Fill in every value written in CAPITALS. The comments in the template say what each one is.
3. Add the new export to `TOOLS` in `src/lib/free-tools.ts`.
4. Add a changelog entry in `src/lib/changelog.ts`.
5. Run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`.

Nothing else changes. `src/lib/free-tools.test.ts` checks every page in `TOOLS`, so a new page
is checked the day it is added.

## What each value has to pass

| Value | Rule | Checked by the tests |
|---|---|---|
| `slug` | Lowercase words joined by hyphens. Never changed once live. | Yes |
| `limit` | Read from the platform's own help page on the day you write the page. At least 80, the shortest the tool can write for. | At least 80 |
| `limitSource` | The platform's own page wherever it publishes the number. Where it doesn't (Threads), a named guide, and the answer says so. | Starts with `https://` |
| `lineBreaks` | `false` when the platform shows the text on one line (X, LinkedIn's headline). The tool then writes one-line versions only. | No: check in the platform's app |
| `alias` | Optional. A name people still search for, shown in brackets: "Twitter" for X. | No |
| `boxes` | Optional. Other labels or examples for the tool's four boxes. | No |
| `description` | 160 characters at most. Says the tool is free. | Yes |
| `intro` | States the limit. | Yes |
| `explainer` | 140 to 160 words across its paragraphs. | Yes |
| `faq` | Exactly four. Each has the search it came from in `query`. | Yes |
| `cta` | One button. Names only what Post Social can post on that platform. | No: read it yourself |

## Where the four questions come from

Use what people really search, not questions that sound likely, and pick the four with the
most searches that the page can answer truthfully.

1. Collect candidates. DataForSEO's keyword suggestions for the platform's field
   ("tiktok bio") return the searches that contain it, with their monthly numbers. Google's
   own search suggestions are a free second source.
2. Keep the questions (they start with "how", "what", "where", "can" and so on) and sort them
   by monthly searches in the United States.
3. Take the top four that are about writing or setting the bio. Skip ones the page can't
   answer, and fold near-duplicates into one answer.
4. Put each one in `query` as people type it. In the file's top comment, write each question's
   monthly searches, where the numbers came from and the day you read them.

The DataForSEO login is never written in the repo. Ask Aki for it through a secure card.

Every fact in an answer needs a source. Link the platform's own help page in the answer where
there is one. If the only source is a news report or another site, link that, and leave the
fact out if you can't find a source at all.

## What people search for

Average monthly searches in the United States for each page's own search (DataForSEO, read
2026-12-19). Read them again before you write a new page: they change.

| Page | Search it aims at | Monthly searches |
|---|---|---|
| Instagram | instagram bio generator | 1,300 |
| LinkedIn | linkedin headline generator | 720 |
| TikTok | tiktok bio generator | 320 |
| X | twitter bio generator | 170 |
| Threads | threads bio generator | 10 |
| Bluesky | bluesky bio generator | none recorded |

Two choices follow from the numbers. LinkedIn's page is a headline generator, not a bio
generator ("linkedin bio generator" had 90). X's page says "Twitter" beside "X" (`alias`),
because "x bio generator" had 10.

## Rules for the words

- Don't call the tool "AI". It arranges the visitor's own answers; it doesn't write new text.
- No user counts, testimonials or "trusted by" lines.
- Don't repeat the pricing line ("Your first 2 accounts are free") in the call to action. The
  pricing page says it.
- Post Social schedules posts. It does not change a profile's bio, so the call to action
  invites people to schedule the posts that go with their new bio.
- The line under the tool ("Nothing you type is sent anywhere") is true only while the bios
  are written in the browser. See the next section.

## How the bios are written

`src/lib/bio-writer.ts` arranges the visitor's answers into up to six layouts and keeps each
one inside the page's `limit`. When an answer doesn't fit, it is left out and the bio says it
was shortened, which happens often on TikTok's 80 characters. On a one-line platform the parts
are divided with " | " instead of line breaks. It runs in the browser and calls nothing.

`writeBios` is the one place the bios come from. When Post Social has its own text generator,
call it from there and every free tool page uses it. On that day, also remove the line
"Runs in your browser. Nothing you type is sent anywhere." from
`src/components/free-tools/bio-generator.tsx`, and stop saying it in new changelog entries.

## A platform that needs different boxes

The four boxes ("What you do", "Who it's for", "One thing worth knowing", "What people should
do next") suit a bio on any platform. Where a platform needs other words, set `boxes` in its
content file: LinkedIn's page asks "Who you help" and "What you're open to" and shows its own
examples. If a page needs a box that isn't one of the four, add it to
`src/components/free-tools/bio-generator.tsx` rather than making a second tool.
