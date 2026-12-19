import type { Metadata } from "next";
import Link from "next/link";
import { BlogShell, JsonLd } from "@/components/blog/blog-parts";
import { Label } from "@/components/landing/site-chrome";
import { CopyPrompt } from "@/components/skills/copy-prompt";
import { markdownPath } from "@/lib/public-pages";
import { SITE } from "@/lib/site";
import { SKILL_PAGES, SKILLS_DESCRIPTION, SKILLS_PATH, SKILLS_TITLE, skillPath, skillsJsonLd } from "@/lib/skill-pages";

// The list of skills. It is built from the same list as the skill pages
// (src/lib/skill-pages.ts), so a new skill appears here without another change.
const title = `${SKILLS_TITLE} · Post Social`;
const url = `${SITE}${SKILLS_PATH}`;

export const metadata: Metadata = {
  title,
  description: SKILLS_DESCRIPTION,
  alternates: { canonical: url, types: { "text/markdown": `${SITE}${markdownPath(SKILLS_PATH)}` } },
  openGraph: { title, description: SKILLS_DESCRIPTION, siteName: "Post Social", type: "website", url },
  twitter: { card: "summary_large_image", title, description: SKILLS_DESCRIPTION },
};

const QUIET_LINK = "inline-flex h-9 items-center rounded-full px-4 text-[13px] text-[#FAF6F0]/75 underline decoration-white/25 underline-offset-4 transition hover:text-[#FAF6F0]";

export default function SkillsPage() {
  return (
    <BlogShell>
      <main className="mx-auto max-w-3xl px-5 pb-24 pt-12 sm:px-8 md:pb-32 md:pt-20">
        <JsonLd data={skillsJsonLd()} />
        <Label>Copy, paste, direct</Label>
        <h1 className="lp-h2 mt-3">{SKILLS_TITLE}</h1>
        <p className="mt-4 max-w-xl leading-relaxed text-[#FAF6F0]/65">
          A skill is a repeatable process that tells your AI agent how to do a piece of work. Copy one, paste it into Claude Code, Codex or the agent you use, and it takes you through the job step by step. Free, with no sign-up.
        </p>

        <ul className="mt-12 space-y-4">
          {SKILL_PAGES.map((skill) => (
            <li key={skill.slug}>
              <article className="lp-card p-6 md:p-7">
                <p className="lp-label">{skill.category}</p>
                <h2 className="mt-3 text-xl font-medium tracking-[-0.02em] md:text-2xl">
                  <Link href={skillPath(skill.slug)} className="transition hover:text-[#FFC48A]">
                    {skill.name}
                  </Link>
                </h2>
                <p className="mt-2 text-[15px] leading-relaxed text-[#FAF6F0]/65">{skill.job}</p>
                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <CopyPrompt prompt={skill.prompt} name={skill.name} look="quiet" />
                  <Link href={skillPath(skill.slug)} aria-label={`Read about the ${skill.name} skill`} className={QUIET_LINK}>
                    Read how it works
                  </Link>
                </div>
              </article>
            </li>
          ))}
        </ul>
      </main>
    </BlogShell>
  );
}
