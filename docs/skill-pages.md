# Skill pages

Skills live at `/skills/<slug>`. A skill is a repeatable process that tells an AI agent how to
do a piece of work. It can be any kind of work, not only content. A visitor copies it as a
prompt and pastes it into their own AI agent (Claude Code, Codex and others), and each skill
has a page that explains it. Skills need no account and are not connected to Post Social's API: they are made
to be found in search. The first one is "Make your own AI micro drama" at
`/skills/ai-micro-drama`.

They are not the same thing as the agent skills in `src/lib/agent-skills.ts`, which are the
instructions an agent loads to use Post Social itself.

Every skill page has the same parts, in this order:

1. The title, the answer in a few sentences, and a button that copies the prompt.
2. The body: what it is, who does what, what you need, how to use it, the steps.
3. The prompt in full, so people can read what they are pasting.
4. Four questions, each taken from a real search.
5. One call to action: the part of the job Post Social does.

A skill is one file of content. The page, its card on the list at `/skills`, the sitemap
entry, the Markdown version, the line in `llms.txt` and the data search engines read are all
built from that file. The footer of the public site links to `/skills`.

## Add a skill

1. Copy `src/content/skills/template.ts` to `src/content/skills/<slug>.ts` and rename the
   export.
2. Fill in every value written in CAPITALS. The comments in the template say what each one is.
3. Add the new export to `SKILLS` in `src/lib/skill-pages.ts`.
4. Add a changelog entry in `src/lib/changelog.ts`.
5. Run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`.

`src/lib/skill-pages.test.ts` checks every skill in `SKILLS`, so a new one is checked the day
it is added.

## What each value has to pass

| Value | Rule | Checked by the tests |
|---|---|---|
| `slug` | Lowercase words joined by hyphens. Never changed once live. | Yes |
| `job` | One line in the visitor's words, ending with a full stop. | Yes |
| `description` | 160 characters at most. Says it is free. | Yes |
| `prompt` | 300 to 1,200 words, complete in itself. | Length only |
| `sections` | At least 600 words in all. Each `id` is unique. Each heading is a question. | Yes |
| `faq` | Exactly four. Each has the search it came from in `query`. | Yes |
| `cta` | One button. Says only what Post Social can do. | No: read it yourself |

## Writing the prompt

The prompt is the product, so write it for the agent that will read it:

- Say who does what. The person decides; the agent does the work and checks it.
- Put the rules first. Every prompt keeps these: never spend or post without the person's yes,
  never ask for a key in the chat, real faces and voices only with written consent.
- Say where to start, so the agent's first reply is a question the person can answer.
- Give the steps in order, each with what to make and what to show the person.
- Say how to work: one step at a time, options where taste decides, corrections saved as rules.
- Leave out anything that needs this site. There is no installer and no account behind it.

Never put a key, a voice ID, a private file path or a real person's name in a prompt. It is
public and people paste it as it is.

## The questions and the numbers

Pick the four questions by monthly searches, the same way as the free tool pages
(`docs/free-tool-pages.md`, "Where the four questions come from"). In the file's top comment,
write each question's monthly searches, the searches the page aims at, where the numbers came
from and the day you read them.

Numbers on the page (costs, shares, times) must be our own or have a source. Say whose they
are: "The Caged Oga costs about ..." rather than "an episode costs ...".

## Rules for the words

- Say "AI agent", not "AI", for the thing that does the work. A genre name such as "AI micro
  drama" is fine.
- No user counts, testimonials or "trusted by" lines.
- Name the tools the skill really uses, and say what each is for.
