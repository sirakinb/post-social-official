import { ImageResponse } from "next/og";
import { BLOG_POSTS, blogPost, postDay } from "@/lib/blog";

// The share card for a post (1200 x 630), drawn from its title so every post gets its own.
// Built with the site for the posts that exist, like the pages themselves.
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Post Social blog";
export const generateStaticParams = () => BLOG_POSTS.map((post) => ({ slug: post.slug }));

export default async function PostShareImage({ params }: { params: Promise<{ slug: string }> }) {
  const post = blogPost((await params).slug);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          color: "#FAF6F0",
          backgroundColor: "#0B0816",
          backgroundImage: "radial-gradient(circle at 15% 110%, rgba(255,170,100,0.32), transparent 55%), radial-gradient(circle at 85% -10%, rgba(155,108,255,0.45), transparent 55%)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", fontSize: 26, letterSpacing: 9, textTransform: "uppercase" }}>Post Social</div>
          <div style={{ display: "flex", fontSize: 22, letterSpacing: 5, textTransform: "uppercase", color: "#FFC48A" }}>{post ? `Blog / ${post.category}` : "Blog"}</div>
        </div>
        <div style={{ display: "flex", fontSize: 76, lineHeight: 1.08, letterSpacing: -2.5, maxWidth: 1000 }}>{post?.title ?? "The Post Social blog"}</div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 26, color: "rgba(250,246,240,0.65)" }}>
          <div style={{ display: "flex" }}>{post ? postDay(post.publishedAt) : ""}</div>
          <div style={{ display: "flex" }}>postsocial.xyz/blog</div>
        </div>
      </div>
    ),
    size,
  );
}
