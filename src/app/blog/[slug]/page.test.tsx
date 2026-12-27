import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BLOG_POSTS, blogPath, blogPost, postDay } from "@/lib/blog";
import BlogPostPage, { dynamicParams, generateMetadata, generateStaticParams } from "./page";

vi.mock("../../fonts", () => ({ Fraunces: { variable: "font-fraunces" }, GeistPixelGrid: { variable: "font-pixel" } }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

const post = blogPost("post-social-official-mcp-registry")!;
const open = async (slug: string) => render(await BlogPostPage({ params: Promise.resolve({ slug }) }));

describe("BlogPostPage", () => {
  it("renders all eleven December updates without showing editorial notes", async () => {
    const { container } = await open("december-20-2026-product-updates");
    const article = container.querySelector("article")!;
    expect(article.querySelectorAll("h2")).toHaveLength(12); // Eleven updates and the FAQ.
    expect(article).toHaveTextContent("90 days");
    expect(article).toHaveTextContent("card on file");
    expect(article).not.toHaveTextContent(/Screenshot:|Code placeholder:/);
  });

  it("is built only for the posts that exist", async () => {
    expect(dynamicParams).toBe(false);
    expect(generateStaticParams()).toEqual(BLOG_POSTS.map((item) => ({ slug: item.slug })));
    await expect(open("no-such-post")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("opens with the title, the date and the answer, then every section under its own heading", async () => {
    const { container } = await open(post.slug);
    expect(screen.getByRole("heading", { level: 1, name: post.title })).toBeInTheDocument();
    expect(screen.getAllByText(postDay(post.publishedAt))[0]).toHaveAttribute("datetime", post.publishedAt);
    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual([...post.sections.map((section) => section.heading), "Questions and answers"]);
    // The answer is the first paragraph of the article, before the contents list.
    const article = container.querySelector("article")!;
    expect(article.querySelector(":scope > p")!.textContent).toContain("xyz.postsocial/post-social");
    expect(article.querySelector(":scope > p")!.compareDocumentPosition(screen.getByRole("navigation", { name: "On this page" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("links each line of the contents list to a heading that is on the page", async () => {
    await open(post.slug);
    const contents = within(screen.getByRole("navigation", { name: "On this page" })).getAllByRole("link");
    expect(contents).toHaveLength(post.sections.length + 1);
    for (const link of contents) {
      const target = document.getElementById(link.getAttribute("href")!.slice(1));
      expect(target?.tagName).toBe("H2");
      expect(target?.textContent).toBe(link.textContent);
    }
  });

  it("shows code as it was written and answers each question in the open", async () => {
    const { container } = await open(post.slug);
    const code = [...container.querySelectorAll("pre code")].map((node) => node.textContent);
    expect(code).toContain("claude mcp add --transport http post-social https://www.postsocial.xyz/mcp");
    for (const item of post.faq) expect(screen.getByRole("heading", { level: 3, name: item.q })).toBeInTheDocument();
    expect(container.querySelector("details")).toBeNull();
  });

  it("leads back to the blog, on to the connect guide and to the Markdown version", async () => {
    await open(post.slug);
    expect(within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByRole("link", { name: "Blog" })).toHaveAttribute("href", "/blog");
    expect(screen.getByRole("link", { name: "Read as Markdown" })).toHaveAttribute("href", `/markdown${blogPath(post.slug)}`);
    expect(within(screen.getByRole("complementary", { name: "Try Post Social" })).getByRole("link", { name: "Connect your AI agent" })).toHaveAttribute("href", "/docs/connect");
  });

  it("ends a post that has them with its related pages, and leaves the block out of one that has none", async () => {
    const listPost = blogPost("social-media-schedulers-inside-claude-or-chatgpt")!;
    const { unmount } = await open(listPost.slug);
    const related = screen.getByRole("region", { name: "Related pages" });
    expect(within(related).getAllByRole("link").map((link) => [link.getAttribute("href"), link.textContent])).toEqual(listPost.related!.map(({ href, label }) => [href, label]));
    // After the questions, inside the article, so the Markdown version carries it too.
    expect(screen.getByRole("heading", { level: 2, name: "Questions and answers" }).compareDocumentPosition(related) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(related.closest("article")).not.toBeNull();
    unmount();

    expect(post.related).toBeUndefined();
    await open(post.slug);
    expect(screen.queryByRole("heading", { level: 2, name: "Related pages" })).toBeNull();
  });

  it("keeps the pricing line out of the button band", async () => {
    await open(post.slug);
    const band = screen.getByRole("complementary", { name: "Try Post Social" });
    expect(band).toHaveTextContent("Post Social publishes it to your social accounts.");
    expect(band).not.toHaveTextContent(/first 2 accounts are free/i);
  });

  it("tells search engines and share cards what the post is", async () => {
    const url = `https://www.postsocial.xyz${blogPath(post.slug)}`;
    const metadata = await generateMetadata({ params: Promise.resolve({ slug: post.slug }) });
    expect(metadata.title).toBe(`${post.title} · Post Social`);
    expect(metadata.description).toBe(post.description);
    expect(metadata.alternates).toMatchObject({ canonical: url });
    expect(metadata.openGraph).toMatchObject({ type: "article", url, publishedTime: post.publishedAt });

    const { container } = await open(post.slug);
    const data = JSON.parse(container.querySelector('script[type="application/ld+json"]')!.textContent!);
    expect(data["@graph"].map((node: { "@type": string }) => node["@type"])).toEqual(["BlogPosting", "BreadcrumbList", "FAQPage", "Organization"]);
  });
});
