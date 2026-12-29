import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import React from "react";
import { FREE_ACCOUNTS } from "@/lib/pricing";
import LandingPage from "./page";

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => React.createElement("div", { "data-testid": "image", "data-src": src, "data-alt": alt }),
}));
vi.mock("./fonts", () => ({ Fraunces: { variable: "font-fraunces" }, GeistPixelGrid: { variable: "font-pixel" } }));
// Canvas and WebGL layers draw nothing in jsdom; the wordmark keeps its accessible name.
vi.mock("@/components/landing/dusk-sky", () => ({ DuskSky: () => null }));
vi.mock("@/components/landing/particle-wordmark", () => ({
  ParticleWordmark: ({ label }: { label: string }) => React.createElement("canvas", { role: "img", "aria-label": label }),
}));
vi.mock("./waitlist-action", () => ({ joinWaitlist: vi.fn(async () => ({ ok: true })) }));

describe("LandingPage", () => {
  it("tells search engines who makes Post Social, what the app is and what its questions are", () => {
    render(<LandingPage />);
    const script = document.querySelector('script[type="application/ld+json"]') as HTMLScriptElement;
    const data = JSON.parse(script.textContent ?? "") as { "@context": string; "@graph": Record<string, unknown>[] };
    expect(data["@context"]).toBe("https://schema.org");
    type Node = Record<string, unknown> & { "@id": string; logo: { url: string }; sameAs: string[]; offers: object; mainEntity: { name: string; acceptedAnswer: { text: string } }[] };
    const one = (type: string) => data["@graph"].find((item) => item["@type"] === type) as Node;
    expect(data["@graph"].map((item) => item["@type"])).toEqual(["Organization", "WebSite", "SoftwareApplication", "FAQPage"]);

    const organization = one("Organization");
    expect(organization).toMatchObject({ name: "Post Social", alternateName: "PostSocial", url: "https://www.postsocial.xyz" });
    expect(organization.logo.url).toBe("https://www.postsocial.xyz/post-social-icon-1024.png");
    // Only places that are ours: the public repository and the npm package.
    expect(organization.sameAs).toEqual(["https://github.com/sirakinb/post-social-official", "https://www.npmjs.com/package/postsocial"]);

    expect(one("WebSite")).toMatchObject({ name: "Post Social", url: "https://www.postsocial.xyz", publisher: { "@id": organization["@id"] } });

    const app = one("SoftwareApplication");
    expect(app).toMatchObject({ name: "Post Social", applicationCategory: "BusinessApplication", operatingSystem: "Web" });
    expect(app.offers).toMatchObject({ "@type": "Offer", price: "0", priceCurrency: "USD", description: `Your first ${FREE_ACCOUNTS} connected accounts are free.` });
    // No ratings or reviews until there are real ones.
    expect(JSON.stringify(data)).not.toMatch(/aggregateRating|reviewCount|ratingValue|"review"/);

    // Every question on the page, word for word.
    const faq = document.getElementById("faq") as HTMLElement;
    const questions = one("FAQPage").mainEntity;
    expect(questions).toHaveLength(faq.querySelectorAll("details").length);
    for (const question of questions) {
      expect(within(faq).getByText(question.name)).toBeInTheDocument();
      expect(within(faq).getByText(question.acceptedAnswer.text)).toBeInTheDocument();
    }
  });

  it("keeps the headline, with the two words set in the display face", () => {
    render(<LandingPage />);
    const h1 = screen.getByRole("heading", { level: 1, name: /Social media management for AI-native creators and operators/i });
    expect(within(h1).getByText("AI-native")).toHaveClass("lp-display");
    expect(within(h1).getByText("operators")).toHaveClass("lp-display");
  });

  it("opens at dusk with the particle wordmark and the platforms that work today", () => {
    render(<LandingPage />);
    expect(screen.getByRole("img", { name: "Post Social" })).toBeInTheDocument();
    const images = screen.getAllByTestId("image").map((i) => i.getAttribute("data-src"));
    expect(images).toContain("/landing/hero-dusk-2560.webp");
    const strip = screen.getByRole("list", { name: /Publishes to TikTok, Instagram, Facebook Pages, Threads, YouTube, LinkedIn, Bluesky and X/ });
    expect(within(strip).getAllByRole("listitem")).toHaveLength(8);
  });

  it("links each section from the header", () => {
    render(<LandingPage />);
    const nav = screen.getByRole("navigation", { name: "Landing page" });
    for (const [label, id] of [["AI agents", "agents"], ["How it works", "how-it-works"], ["Features", "features"], ["Platforms", "platforms"], ["FAQ", "faq"]]) {
      expect(within(nav).getByRole("link", { name: label })).toHaveAttribute("href", `#${id}`);
      expect(document.getElementById(id)).not.toBeNull();
    }
  });

  it("sends Pricing to its own page and no longer shows pricing on the landing", () => {
    render(<LandingPage />);
    const nav = screen.getByRole("navigation", { name: "Landing page" });
    expect(within(nav).getByRole("link", { name: "Pricing" })).toHaveAttribute("href", "/pricing");
    expect(document.getElementById("pricing")).toBeNull();
    expect(screen.queryByLabelText("Number of connected accounts")).toBeNull();
  });

  it("shows real Claude screenshots and stays light on app screens, each described", () => {
    render(<LandingPage />);
    const screens = screen.getAllByTestId("image").filter((i) => /^\/landing\/(app|claude)-/.test(i.getAttribute("data-src") ?? ""));
    expect(screens.map((i) => i.getAttribute("data-src"))).toEqual(["/landing/claude-chat.webp", "/landing/claude-connector.webp", "/landing/app-home.webp"]);
    for (const s of screens) expect(s.getAttribute("data-alt")?.length).toBeGreaterThan(10);
    // The real chat sits in the Use with AI section; the connector permissions sit under Features.
    expect(document.querySelector('#agents [data-src="/landing/claude-chat.webp"]')).not.toBeNull();
    expect(document.querySelector('#features [data-src="/landing/claude-connector.webp"]')).not.toBeNull();
    // The Claude chat is labelled as Claude; the app's own screen needs no label.
    expect(within(document.getElementById("agents") as HTMLElement).getByText("Claude")).toBeInTheDocument();
    expect(within(document.getElementById("features") as HTMLElement).queryByText("Post Social")).toBeNull();
  });

  it("is honest about platforms: eight live, nothing promised", () => {
    render(<LandingPage />);
    const platforms = document.getElementById("platforms") as HTMLElement;
    const list = within(platforms).getByRole("list", { name: "Supported platforms" });
    expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["TikTok", "Instagram", "Facebook Pages", "Threads", "YouTube", "LinkedIn", "Bluesky", "X"]);
    expect(document.body.textContent).not.toMatch(/\d+%|free trial|testimonial|eight destinations/i);
  });

  it("shows comment-to-DM right after the platforms, saying only what it does today", () => {
    render(<LandingPage />);
    const section = document.getElementById("automations") as HTMLElement;
    expect(within(section).getByRole("heading", { level: 2, name: "They comment your keyword. They get your link." })).toBeInTheDocument();
    expect(within(section).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Instagram and Facebook Pages, on one post or every post",
      "Up to 3 link buttons, with every click counted",
      "Set up, change or pause it from Claude, ChatGPT or any AI agent",
      "Free for the first 100 people each month",
    ]);
    // The example: what you ask your agent, the comment, and the DM with its button.
    const example = within(section).getByRole("figure");
    expect(example.textContent).toContain("When someone comments GUIDE on my last reel, DM them the link to my guide.");
    // The commenter is a person with a name and a photo, and her comment carries the keyword.
    expect(within(example).getByText("Sofia comments on your reel")).toBeInTheDocument();
    expect(within(example).getByText("sofia.ramirez")).toBeInTheDocument();
    expect(example.textContent).toContain("GUIDE please! I need this.");
    expect(example.querySelector('[data-src="/landing/commenter-sofia.webp"]')).toHaveAttribute("data-alt", "Sofia's profile photo");
    expect(within(example).getByText("Sofia gets your DM")).toBeInTheDocument();
    expect(example.textContent).toContain("Hi @sofia.ramirez, here's the guide you asked for.");
    expect(example.textContent).toContain("Get the guide");
    // It follows the platforms and comes before the questions.
    const platforms = document.getElementById("platforms") as HTMLElement;
    const faq = document.getElementById("faq") as HTMLElement;
    expect(platforms.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(section.compareDocumentPosition(faq) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Nothing it can't do yet: no flows, broadcasts, email capture or follow gates.
    expect(section.textContent).not.toMatch(/flow|broadcast|sequence|email|follow|WhatsApp|TikTok/i);
    // The questions cover it too, with the price.
    expect(within(faq).getByText("Can it DM people who comment on my posts?")).toBeInTheDocument();
    expect(faq.textContent).toContain("Comment-to-DM automations are free for the first 100 people they message each month, then 2 cents a person.");
  });

  it("plays the product video in the hero, with captions", () => {
    render(<LandingPage />);
    const video = document.querySelector("#demo video") as HTMLVideoElement;
    expect(video).not.toBeNull();
    expect(video).toHaveAttribute("controls");
    expect(video).toHaveAttribute("preload", "none");
    expect(video).toHaveAttribute("poster", "/landing/product-video-poster.webp");
    expect(video.querySelector("source")).toHaveAttribute("src", "/landing/product-video.mp4");
    expect(video.querySelector("track")).toHaveAttribute("src", "/landing/product-video.vtt");
    expect(video.getAttribute("aria-label")?.length).toBeGreaterThan(10);
    expect(screen.queryByRole("img", { name: "Product video coming soon" })).toBeNull();
    const agents = document.getElementById("agents") as HTMLElement;
    expect(video.compareDocumentPosition(agents) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText("Stop rebuilding the same post five times.")).toBeNull();
  });

  it("keeps the testimonials section hidden until there are real quotes", () => {
    render(<LandingPage />);
    expect(document.getElementById("people")).toBeNull();
  });

  it("answers common questions in an accessible list", () => {
    render(<LandingPage />);
    const faq = document.getElementById("faq") as HTMLElement;
    expect(faq.querySelectorAll("details").length).toBeGreaterThanOrEqual(6);
    expect(within(faq).getByText("Can my AI agent publish for me?")).toBeInTheDocument();
  });

  it("links to sign in, docs and the legal pages", () => {
    render(<LandingPage />);
    expect(screen.getAllByRole("link", { name: "Sign in" })[0]).toHaveAttribute("href", "/beta/login");
    // The small print sits by itself in the bottom bar.
    const legal = within(screen.getByRole("navigation", { name: "Legal" })).getAllByRole("link");
    expect(legal.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([["Terms", "/terms"], ["Privacy", "/privacy"], ["Data deletion", "/data-deletion"]]);
    expect(within(screen.getByRole("navigation", { name: "Developers" })).getByRole("link", { name: "Docs" })).toHaveAttribute("href", "/docs");
  });

  it("groups the footer into four named columns", () => {
    render(<LandingPage />);
    const footer = within(screen.getByRole("contentinfo"));
    const column = (name: string) => within(footer.getByRole("navigation", { name })).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")]);
    expect(footer.getAllByRole("navigation").map((nav) => nav.getAttribute("aria-label"))).toEqual(["Product", "Works with", "Developers", "Resources", "Legal"]);
    expect(column("Product")).toEqual([["How it works", "/#how-it-works"], ["Features", "/#features"], ["Platforms", "/#platforms"], ["Comment to DM", "/#automations"], ["Pricing", "/pricing"], ["Changelog", "/changelog"]]);
    // Each app leads to its own setup steps on the connect page.
    expect(column("Works with")).toEqual([["Claude", "/docs/connect#claude"], ["ChatGPT", "/docs/connect#chatgpt"], ["Meta Muse", "/docs/connect#muse"], ["Grok", "/docs/connect#grok"], ["All apps →", "/docs/connect"]]);
    expect(column("Developers")).toEqual([["Docs", "/docs"], ["Quickstart", "/docs/quickstart"], ["REST API", "/docs/api"], ["Agent tools", "/docs/tools"], ["Command line", "/docs/cli"]]);
    expect(column("Resources")).toEqual([["Blog", "/blog"], ["Connect guides", "/connect"], ["MCP servers", "/mcp-servers"], ["Free tools", "/tools"], ["Skills", "/skills"], ["Affiliates", "/affiliates"], ["Compare", "/compare"], ["Alternatives", "/alternatives"], ["Pricing guides", "/guides"]]);
    // Single comparison pages are reached through their directory, not listed here.
    expect(footer.queryByRole("link", { name: /Postiz/ })).toBeNull();
    // Every section link has a section to land on.
    for (const [, href] of column("Product").filter(([, href]) => href!.startsWith("/#"))) expect(document.getElementById(href!.slice(2))).not.toBeNull();
  });

  it("every waitlist button opens the form, and Escape closes it", () => {
    render(<LandingPage />);
    const buttons = screen.getAllByRole("button", { name: /Join the waitlist|Get early access/ });
    expect(buttons.length).toBeGreaterThanOrEqual(3);
    fireEvent.click(buttons[0]);
    const dialog = screen.getByRole("dialog", { name: "Join the waitlist" });
    expect(within(dialog).getByLabelText("Email address")).toHaveFocus();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
