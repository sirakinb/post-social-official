import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Block, BlogShell, JsonLd, Rich } from "@/components/blog/blog-parts";
import { PrimaryCta } from "@/components/landing/site-chrome";
import { CopyPrompt } from "@/components/skills/copy-prompt";
import { BETA_SIGNUP, signupOpen } from "@/lib/insforge/auth-rules";
import { markdownPath } from "@/lib/public-pages";
import { SITE } from "@/lib/site";
import { SKILL_PAGES, SKILLS_PATH, skillJsonLd, skillPage, skillPath } from "@/lib/skill-pages";

// A skill's page: the prompt to copy, what it does and what it needs, four questions and one
// call to action. Every skill in src/lib/skill-pages.ts gets this page; anything else is a 404.
export const dynamicParams = false;
export const generateStaticParams = () => SKILL_PAGES.map((skill) => ({ slug: skill.slug }));

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const skill = skillPage((await params).slug);
  if (!skill) return {};
  const url = `${SITE}${skillPath(skill.slug)}`;
  const title = `${skill.title}: a skill for your AI agent · Post Social`;
  return {
    title,
    description: skill.description,
    alternates: { canonical: url, types: { "text/markdown": `${SITE}${markdownPath(skillPath(skill.slug))}` } },
    openGraph: { title, description: skill.description, siteName: "Post Social", type: "article", url, publishedTime: skill.publishedAt, modifiedTime: skill.updatedAt ?? skill.publishedAt, section: skill.category, authors: ["Post Social"] },
    twitter: { card: "summary_large_image", title, description: skill.description },
  };
}

const H2 = "scroll-mt-8 text-2xl font-medium tracking-[-0.025em] md:text-[1.75rem]";

export default async function SkillPageRoute({ params }: Props) {
  const skill = skillPage((await params).slug);
  if (!skill) notFound();
  const contents = [...skill.sections.map((section) => ({ id: section.id, label: section.heading })), { id: "the-prompt", label: "The prompt" }, { id: "questions", label: "Questions and answers" }];

  return (
    <BlogShell>
      <main className="mx-auto max-w-2xl px-5 pb-24 pt-10 [overflow-wrap:anywhere] sm:px-8 md:pb-32 md:pt-16">
        <JsonLd data={skillJsonLd(skill)} />
        <article>
          <header>
            <nav aria-label="Breadcrumb" className="text-sm text-[#FAF6F0]/50">
              {/* The slash between them is drawn, not written, so it stays out of the Markdown version. */}
              <ol className="flex flex-wrap items-center gap-2">
                <li><Link href="/" className="hover:text-[#FAF6F0]">Home</Link></li>
                <li className="flex items-center gap-2 before:content-['/']"><Link href={SKILLS_PATH} className="hover:text-[#FAF6F0]">Skills</Link></li>
              </ol>
            </nav>
            <p className="lp-label mt-8">{skill.category} skill</p>
            <h1 className="lp-h2 mt-3 text-balance">{skill.title}</h1>
          </header>

          {/* The answer first: the whole page in a few sentences, for readers and for AI answers. */}
          <p className="mt-6 text-lg leading-relaxed text-[#FAF6F0]/90 md:text-xl md:leading-relaxed">
            <Rich text={skill.answer} />
          </p>

          <div className="mt-8">
            <CopyPrompt prompt={skill.prompt} name={skill.name} />
            <p className="mt-3 text-sm leading-relaxed text-[#FAF6F0]/50">{skill.pasteInto}</p>
          </div>

          <nav aria-label="On this page" className="lp-card mt-10 p-5 md:p-6">
            <p className="lp-label">On this page</p>
            <ol className="mt-3 space-y-2 text-[15px] text-[#FAF6F0]/70">
              {contents.map((item) => (
                <li key={item.id}>
                  <a href={`#${item.id}`} className="transition hover:text-[#FAF6F0]">{item.label}</a>
                </li>
              ))}
            </ol>
          </nav>

          {skill.sections.map((section) => (
            <section key={section.id} aria-labelledby={section.id} className="mt-14">
              <h2 id={section.id} className={H2}>{section.heading}</h2>
              <div className="mt-4 space-y-4 text-[16px] leading-[1.75] text-[#FAF6F0]/72">
                {section.blocks.map((block, index) => (
                  <Block key={index} block={block} />
                ))}
              </div>
            </section>
          ))}

          <section aria-labelledby="the-prompt" className="mt-14">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="the-prompt" className={H2}>The prompt</h2>
              <CopyPrompt prompt={skill.prompt} name={skill.name} look="quiet" />
            </div>
            <p className="mt-4 text-[16px] leading-[1.75] text-[#FAF6F0]/72">This is everything the button copies. Read it before you paste it, and change anything that doesn&apos;t suit your series.</p>
            <pre className="lp-card mt-5 whitespace-pre-wrap px-4 py-4 font-mono text-[13px] leading-relaxed text-[#FAF6F0]/85 md:px-5">{skill.prompt}</pre>
          </section>

          <section aria-labelledby="questions" className="mt-14">
            <h2 id="questions" className={H2}>Questions and answers</h2>
            <div className="mt-5 space-y-3">
              {skill.faq.map((item) => (
                <div key={item.q} className="lp-card p-5">
                  <h3 className="font-medium text-[#FAF6F0]">{item.q}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-[#FAF6F0]/65"><Rich text={item.a} /></p>
                </div>
              ))}
            </div>
          </section>
        </article>

        <aside aria-label="Try Post Social" className="lp-card mt-16 p-6 text-center md:p-8">
          <p className="text-xl font-medium tracking-[-0.02em]">{skill.cta.heading}</p>
          <p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-[#FAF6F0]/65">{skill.cta.text}</p>
          <div className="mt-5">
            {signupOpen() ? (
              <Link href={BETA_SIGNUP} className="lp-lantern inline-flex h-11 items-center rounded-full px-5 text-sm">
                {skill.cta.button}
              </Link>
            ) : (
              <PrimaryCta />
            )}
          </div>
        </aside>
      </main>
    </BlogShell>
  );
}
