import { shareCard } from "@/lib/share-card";
import { SKILL_PAGES, SKILLS_TITLE, skillPage } from "@/lib/skill-pages";

// The share card for a skill, drawn from its title (src/lib/share-card.tsx).
export { contentType, size } from "@/lib/share-card";
export const alt = "Post Social: a skill for your AI agent";
export const generateStaticParams = () => SKILL_PAGES.map(({ slug }) => ({ slug }));

export default async function SkillShareImage({ params }: { params: Promise<{ slug: string }> }) {
  const skill = skillPage((await params).slug);
  return shareCard({ title: skill?.title ?? SKILLS_TITLE, section: skill ? `${skill.category} skill` : "Skills", address: "postsocial.xyz/skills" });
}
