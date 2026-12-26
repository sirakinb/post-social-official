import { BLOG_TITLE } from "@/lib/blog";
import { shareCard } from "@/lib/share-card";

// The share card for the list of posts, drawn from its title (src/lib/share-card.tsx). Each
// post has its own in [slug].
export { contentType, size } from "@/lib/share-card";
export const alt = "Post Social blog";

export default function BlogShareImage() {
  return shareCard({ title: BLOG_TITLE, section: "Blog", address: "postsocial.xyz/blog" });
}
