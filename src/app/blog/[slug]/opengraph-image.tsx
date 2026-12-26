import { BLOG_POSTS, BLOG_TITLE, blogPost, postDay } from "@/lib/blog";
import { shareCard } from "@/lib/share-card";

// The share card for a post (1200 x 630), drawn from its title so every post gets its own
// (src/lib/share-card.tsx). Built with the site for the posts that exist, like the pages themselves.
export { contentType, size } from "@/lib/share-card";
export const alt = "Post Social blog";
export const generateStaticParams = () => BLOG_POSTS.map((post) => ({ slug: post.slug }));

export default async function PostShareImage({ params }: { params: Promise<{ slug: string }> }) {
  const post = blogPost((await params).slug);
  return shareCard({ title: post?.title ?? BLOG_TITLE, section: post ? `Blog / ${post.category}` : "Blog", address: "postsocial.xyz/blog", note: post ? postDay(post.publishedAt) : "" });
}
