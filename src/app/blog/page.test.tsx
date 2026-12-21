import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BLOG_POSTS, blogPath, postDay } from "@/lib/blog";
import BlogPage, { metadata } from "./page";

vi.mock("../fonts", () => ({ Fraunces: { variable: "font-fraunces" }, GeistPixelGrid: { variable: "font-pixel" } }));

describe("BlogPage", () => {
  it("lists every post with its date and a link to it", () => {
    render(<BlogPage />);
    expect(screen.getByRole("heading", { level: 1, name: "The Post Social blog" })).toBeInTheDocument();
    for (const post of BLOG_POSTS) {
      const link = screen.getByRole("link", { name: post.title });
      expect(link).toHaveAttribute("href", blogPath(post.slug));
      const card = link.closest("article")!;
      expect(within(card).getByText(postDay(post.publishedAt))).toHaveAttribute("datetime", post.publishedAt);
      expect(within(card).getByText(post.description)).toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: "RSS feed" })).toHaveAttribute("href", "/blog/rss.xml");
  });

  it("tells search engines where the page lives and what it is", () => {
    expect(metadata.alternates).toMatchObject({ canonical: "https://www.postsocial.xyz/blog", types: { "application/rss+xml": "https://www.postsocial.xyz/blog/rss.xml" } });
    const { container } = render(<BlogPage />);
    const data = JSON.parse(container.querySelector('script[type="application/ld+json"]')!.textContent!);
    expect(data["@graph"].map((node: { "@type": string }) => node["@type"])).toEqual(["Blog", "BreadcrumbList", "Organization"]);
  });

  it("is linked from the site's footer", () => {
    render(<BlogPage />);
    expect(within(screen.getByRole("navigation", { name: "Resources" })).getByRole("link", { name: "Blog" })).toHaveAttribute("href", "/blog");
  });
});
