import { shareCard } from "@/lib/share-card";
import { SKILLS_TITLE } from "@/lib/skill-pages";

// The share card for the list of skills, drawn from its title (src/lib/share-card.tsx).
export { contentType, size } from "@/lib/share-card";
export const alt = "Post Social: skills for your AI agent";

export default function SkillsShareImage() {
  return shareCard({ title: SKILLS_TITLE, section: "Skills", address: "postsocial.xyz/skills" });
}
