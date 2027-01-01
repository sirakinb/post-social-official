import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { availableOperations } from "../../backend/lib/api/operations";
import { llmsText, MCP_URL } from "./api-docs";
import { BLOG_FEED_PATH, BLOG_POSTS, blogFeed, blogJsonLd, blogPath, blogPost, inline, plain, postDay, postJsonLd, postTexts, readingMinutes, wordCount, type BlogPost } from "./blog";
import { BLOTATO_PLANS } from "@/content/alternatives/blotato";
import { SCHEDULERS_CHECKED, SCHEDULERS_LISTED } from "@/content/blog/social-media-schedulers-inside-claude-or-chatgpt";
import { AYRSHARE, BLOTATO_MCP, HOOTSUITE, MCP_ADDRESSES, MCP_SCHEDULERS, MCP_SCHEDULERS_CHECKED, OUR_REQUESTS_PER_MINUTE, VISTA_SOCIAL, ZERNIO_MCP } from "@/content/blog/social-media-schedulers-with-an-mcp-server";
import { BLOTATO_POSTS_PER_MINUTE, BLOTATO_SOURCES, BLOTATO_TRIAL } from "./blotato-facts";
import { BUFFER_API_LIMITS, BUFFER_ESSENTIALS, BUFFER_FREE } from "./buffer-facts";
import { CONNECT_APPS } from "./connect-apps";
import { METRICOOL_FREE, METRICOOL_PLANS } from "./metricool-facts";
import { NETWORKS, POSTIZ_PLANS } from "./postiz-facts";
import { FREE_ACCOUNTS, PRICE_BANDS, monthlyBill } from "./pricing";
import { PUBLIC_PATHS } from "./public-pages";
import { PUBLER_PLANS, PUBLER_TRIAL_DAYS } from "./publer-facts";
import { SITE } from "./site";
import { ZERNIO_BANDS, ZERNIO_FREE_ACCOUNTS } from "./zernio-facts";

// Pages a post may link to that are not in the sitemap.
const OTHER_PAGES = ["/beta/signup", "/beta/login"];

const links = (post: BlogPost) =>
  postTexts(post)
    .flatMap(inline)
    .filter((part) => part.kind === "link")
    .map((part) => (part as { href: string }).href);

describe("inline", () => {
  it("reads code, bold and links, and leaves everything else as text", () => {
    expect(inline("Add `the address` to **Claude**, then read [the docs](/docs/connect).")).toEqual([
      { kind: "text", text: "Add " },
      { kind: "code", text: "the address" },
      { kind: "text", text: " to " },
      { kind: "bold", text: "Claude" },
      { kind: "text", text: ", then read " },
      { kind: "link", text: "the docs", href: "/docs/connect" },
      { kind: "text", text: "." },
    ]);
    expect(plain("Add `the address` to **Claude**, then read [the docs](/docs/connect).")).toBe("Add the address to Claude, then read the docs.");
  });

  it("only links to this site or an https address, and never reads HTML", () => {
    expect(inline("[x](javascript:alert(1))").some((part) => part.kind === "link")).toBe(false);
    expect(inline("[x](http://example.com)").some((part) => part.kind === "link")).toBe(false);
    // "//example.com" would leave this site while looking like a path on it.
    expect(inline("[x](//example.com)")).toEqual([{ kind: "text", text: "[x](//example.com)" }]);
    expect(inline("[x](https://example.com/a)")).toEqual([{ kind: "link", text: "x", href: "https://example.com/a" }]);
    expect(inline("<script>alert(1)</script>")).toEqual([{ kind: "text", text: "<script>alert(1)</script>" }]);
  });
});

describe("every blog post", () => {
  it("has its own address, newest first, with a time that says its offset", () => {
    expect(BLOG_POSTS.length).toBeGreaterThan(0);
    expect(new Set(BLOG_POSTS.map((post) => post.slug)).size).toBe(BLOG_POSTS.length);
    const times = BLOG_POSTS.map((post) => Date.parse(post.publishedAt));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    for (const post of BLOG_POSTS) {
      expect(post.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      for (const at of [post.publishedAt, ...(post.updatedAt ? [post.updatedAt] : [])]) {
        expect(Number.isNaN(Date.parse(at))).toBe(false);
        expect(at).toMatch(/[+-]\d\d:\d\d$|Z$/);
      }
      expect(blogPost(post.slug)).toBe(post);
    }
    expect(blogPost("no-such-post")).toBeNull();
  });

  it("fits where search results and share cards show it", () => {
    for (const post of BLOG_POSTS) {
      expect(post.title.length).toBeGreaterThanOrEqual(20);
      expect(post.title.length).toBeLessThanOrEqual(65);
      expect(post.description.length).toBeGreaterThanOrEqual(110);
      expect(post.description.length).toBeLessThanOrEqual(165);
      // The description is plain text: it is shown as is.
      expect(plain(post.description)).toBe(post.description);
    }
  });

  it("opens with the answer, asks its headings as questions, and ends with questions people ask", () => {
    for (const post of BLOG_POSTS) {
      expect(plain(post.answer).split(/\s+/).length).toBeGreaterThanOrEqual(25);
      expect(plain(post.answer).split(/\s+/).length).toBeLessThanOrEqual(80);
      expect(post.sections.length).toBeGreaterThanOrEqual(3);
      const ids = [...post.sections.map((section) => section.id), "questions"];
      expect(new Set(ids).size).toBe(ids.length);
      for (const section of post.sections) {
        expect(section.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
        expect(section.heading.endsWith("?")).toBe(true);
        expect(section.blocks.length).toBeGreaterThan(0);
      }
      expect(post.faq.length).toBeGreaterThanOrEqual(3);
      for (const item of post.faq) expect(item.q.endsWith("?")).toBe(true);
      expect(wordCount(post)).toBeGreaterThanOrEqual(400);
      expect(readingMinutes(post)).toBeGreaterThanOrEqual(1);
    }
  });

  it("links only to pages that exist on this site, by their path", () => {
    const known = new Set([...PUBLIC_PATHS, ...OTHER_PAGES]);
    for (const post of BLOG_POSTS) {
      for (const href of links(post)) {
        // Links to this site are written as paths, so they follow the site wherever it runs.
        expect(href.startsWith(SITE)).toBe(false);
        if (href.startsWith("/")) expect(known.has(href.split("#")[0]), `${post.slug} links to ${href}`).toBe(true);
      }
    }
  });

  it("lists related pages that exist, each once, and never itself", () => {
    for (const post of BLOG_POSTS) {
      const related = post.related ?? [];
      expect(new Set(related.map((page) => page.href)).size).toBe(related.length);
      for (const page of related) {
        expect(PUBLIC_PATHS, `${post.slug} lists ${page.href}`).toContain(page.href);
        expect(page.href).not.toBe(blogPath(post.slug));
        expect(page.label.trim()).toBe(page.label);
        expect(page.label.length).toBeGreaterThan(0);
      }
    }
  });

  it("keeps to the house words", () => {
    for (const post of BLOG_POSTS) {
      const text = postTexts(post).map(plain).join("\n");
      // "AI agent", "your agent" or the app's name, never "AI" or "an AI" on its own.
      expect(text).not.toMatch(/\bAIs?\b(?! (agents?|apps?|answers)\b)/);
      expect(text).not.toMatch(/\bship(s|ped|ping)?\b/i);
      expect(text).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
    }
  });
});

describe("what search engines read", () => {
  it("describes the blog and its posts", () => {
    const graph = blogJsonLd()["@graph"];
    const blog = graph.find((node) => node["@type"] === "Blog") as { url: string; blogPost: { url: string }[] };
    expect(blog.url).toBe(`${SITE}/blog`);
    expect(blog.blogPost.map((post) => post.url)).toEqual(BLOG_POSTS.map((post) => `${SITE}${blogPath(post.slug)}`));
    expect(graph.some((node) => node["@type"] === "BreadcrumbList")).toBe(true);
  });

  it("describes each post as an article, with its place on the site and its questions", () => {
    for (const post of BLOG_POSTS) {
      const graph = postJsonLd(post)["@graph"] as Record<string, unknown>[];
      const url = `${SITE}${blogPath(post.slug)}`;
      const article = graph.find((node) => node["@type"] === "BlogPosting")!;
      expect(article).toMatchObject({ headline: post.title, description: post.description, url, mainEntityOfPage: url, datePublished: post.publishedAt, dateModified: post.updatedAt ?? post.publishedAt, image: `${url}/opengraph-image` });
      const trail = graph.find((node) => node["@type"] === "BreadcrumbList") as { itemListElement: { position: number; name: string; item: string }[] };
      expect(trail.itemListElement.map((item) => item.item)).toEqual([SITE, `${SITE}/blog`, url]);
      expect(trail.itemListElement.map((item) => item.position)).toEqual([1, 2, 3]);
      const faq = graph.find((node) => node["@type"] === "FAQPage") as { mainEntity: { name: string; acceptedAnswer: { text: string } }[] };
      expect(faq.mainEntity.map((item) => item.name)).toEqual(post.faq.map((item) => item.q));
      // Answers are plain text there: no marks left in.
      for (const item of faq.mainEntity) expect(item.acceptedAnswer.text).not.toMatch(/[`*]|\]\(/);
      const publisher = graph.find((node) => node["@type"] === "Organization") as { name: string; logo: { url: string } };
      expect(publisher.name).toBe("Post Social");
      expect(publisher.logo.url).toBe(`${SITE}/post-social-icon-1024.png`);
    }
  });
});

describe("where posts are listed", () => {
  it("puts the blog and every post in the public pages, so the sitemap and Markdown for agents include them", () => {
    expect(PUBLIC_PATHS).toContain("/blog");
    for (const post of BLOG_POSTS) expect(PUBLIC_PATHS).toContain(blogPath(post.slug));
  });

  it("lists every post in llms.txt", () => {
    const text = llmsText();
    expect(text).toContain("## Blog");
    for (const post of BLOG_POSTS) expect(text).toContain(`- [${post.title}](${SITE}${blogPath(post.slug)}): ${post.description}`);
  });

  it("serves a feed that names every post and escapes its text", () => {
    const feed = blogFeed();
    expect(feed.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"')).toBe(true);
    expect(feed).toContain(`<atom:link href="${SITE}${BLOG_FEED_PATH}" rel="self" type="application/rss+xml" />`);
    for (const post of BLOG_POSTS) {
      expect(feed).toContain(`<guid isPermaLink="true">${SITE}${blogPath(post.slug)}</guid>`);
      expect(feed).toContain(`<pubDate>${new Date(post.publishedAt).toUTCString()}</pubDate>`);
    }
    expect(feed).not.toMatch(/&(?!amp;|lt;|gt;|quot;|apos;)/);
    expect((feed.match(/<item>/g) ?? []).length).toBe(BLOG_POSTS.length);
  });
});

// The first post states facts about the listing and the server. These keep it true.
describe("the MCP Registry post", () => {
  const post = blogPost("post-social-official-mcp-registry")!;
  const listing = JSON.parse(readFileSync(path.resolve(__dirname, "../../server.json"), "utf8"));
  const codes = post.sections.flatMap((section) => section.blocks).flatMap((block) => ("code" in block ? [block.code] : []));

  it("shows the listing as it is in server.json", () => {
    const shown = JSON.parse(codes.find((code) => code.includes('"remotes"'))!);
    for (const key of ["name", "title", "description", "version", "websiteUrl", "remotes"]) expect(shown[key]).toEqual(listing[key]);
    expect(shown.repository).toEqual({ url: listing.repository.url, source: listing.repository.source });
    expect(post.answer).toContain(`\`${listing.name}\``);
  });

  it("gives the real address and the real number of tools", () => {
    expect(post.answer).toContain(`\`${MCP_URL}\``);
    for (const code of codes.filter((text) => text.includes("postsocial.xyz/mcp"))) expect(code).toContain(MCP_URL);
    expect(postTexts(post).join("\n")).toContain("more than 50 tools");
    // With stats and the inbox on, as on the live site.
    expect(availableOperations({ analyticsPlatforms: ["instagram"], inbox: { all: true, workspaces: [] } }).length).toBeGreaterThan(50);
  });

  it("asks the registry for the listing by its own name", () => {
    expect(codes).toContain(`curl "https://registry.modelcontextprotocol.io/v0.1/servers/${encodeURIComponent(listing.name)}/versions/latest"`);
  });
});

describe("the post on where to find Post Social", () => {
  const post = blogPost("where-to-find-post-social")!;
  const codes = post.sections.flatMap((section) => section.blocks).flatMap((block) => ("code" in block ? [block.code] : []));

  it("points into the connect guide only at apps that have steps there", () => {
    const anchors = links(post).filter((href) => href.startsWith("/docs/connect#")).map((href) => href.split("#")[1]);
    expect(anchors).toEqual(["claude", "chatgpt", "codex", "gemini-cli", "rakazo", "openclaw"]);
    const known = CONNECT_APPS.map((app) => app.id);
    for (const id of anchors) expect(known).toContain(id);
  });

  it("gives the real address and the same install command as the connect guide", () => {
    expect(codes).toContain(MCP_URL);
    const guide = readFileSync(path.resolve(__dirname, "../app/docs/connect/page.tsx"), "utf8");
    const repo = guide.match(/PLUGIN_REPO = "([^"]+)"/)![1];
    expect(codes).toContain(`gemini extensions install ${repo}`);
  });

  it("names the ClawHub skill as it is published", () => {
    const skill = readFileSync(path.resolve(__dirname, "../../integrations/clawhub/post-social/SKILL.md"), "utf8");
    expect(codes).toContain(`npx clawhub@latest install ${skill.match(/^name: (.+)$/m)![1]}`);
  });
});


// The list post states what rivals charge and what Post Social charges. These keep it in step
// with the facts files the comparison pages read, and with the price list.
describe("the post on schedulers inside Claude or ChatGPT", () => {
  const post = blogPost("social-media-schedulers-inside-claude-or-chatgpt")!;
  const [list, free, pick, missing] = post.sections;
  const entries = () => {
    const found = new Map<string, string>();
    let name = "";
    for (const block of list.blocks) {
      if ("h3" in block) name = block.h3;
      else if ("p" in block && name) found.set(name, block.p);
    }
    return found;
  };

  it("stays under 900 words and says the day it was checked", () => {
    expect(wordCount(post)).toBeLessThan(900);
    expect(post.answer).toContain(`Checked on ${SCHEDULERS_CHECKED}.`);
    expect(postDay(post.publishedAt)).toBe(SCHEDULERS_CHECKED);
  });

  it("gives every tool its own entry, in the order the answer names them, Post Social's like the rest", () => {
    expect([...entries().keys()]).toEqual([...SCHEDULERS_LISTED]);
    const named = SCHEDULERS_LISTED.map((name) => post.answer.indexOf(name));
    expect(named.every((at) => at >= 0)).toBe(true);
    expect([...named].sort((a, b) => a - b)).toEqual(named);
    for (const text of entries().values()) expect(text.startsWith("Listed in ")).toBe(true);
  });

  it("puts a link to the tool's own site beside every rival's figures", () => {
    const sites: Record<string, string[]> = {
      Buffer: ["buffer.com"],
      Metricool: ["metricool.com"],
      Publer: ["publer.com"],
      Postiz: ["postiz.com"],
      Blotato: ["blotato.com"],
      Zernio: ["zernio.com"],
    };
    for (const [name, hosts] of Object.entries(sites)) {
      const sources = inline(entries().get(name)!).filter((part) => part.kind === "link").map((part) => new URL((part as { href: string }).href).hostname);
      expect(sources.length, name).toBeGreaterThanOrEqual(3);
      for (const host of sources) expect(hosts.some((site) => host === site || host.endsWith(`.${site}`)), `${name}: ${host}`).toBe(true);
    }
    // Post Social's own entry points at its price list and its setup steps.
    const ours = inline(entries().get("Post Social")!).filter((part) => part.kind === "link").map((part) => (part as { href: string }).href);
    expect(ours).toEqual(expect.arrayContaining(["/pricing", "/docs/connect"]));
  });

  it("states Post Social's price and networks as the price list has them", () => {
    const ours = plain(entries().get("Post Social")!);
    expect(ours).toContain(NETWORKS);
    expect(ours).toContain(`${FREE_ACCOUNTS} accounts, no card`);
    expect(ours).toContain(`$${PRICE_BANDS[0].perAccount} each a month, less from the eleventh`);
    expect(monthlyBill(FREE_ACCOUNTS).total).toBe(0);
    expect(monthlyBill(FREE_ACCOUNTS + 1).total).toBe(PRICE_BANDS[0].perAccount);
    expect(PRICE_BANDS[1].from).toBe(11);
    expect(PRICE_BANDS[1].perAccount).toBeLessThan(PRICE_BANDS[0].perAccount);
  });

  it("states each rival's plan as its comparison page does", () => {
    const text = (name: string) => plain(entries().get(name)!);
    expect(text("Buffer")).toContain(`${BUFFER_FREE.channels} channels, ${BUFFER_FREE.scheduledPerChannel} scheduled posts on each, and ${BUFFER_API_LIMITS.free.perDay} requests a day`);
    expect(text("Buffer")).toContain(`$${BUFFER_ESSENTIALS[0].perChannel} a channel a month`);
    expect(text("Metricool")).toContain(`${METRICOOL_FREE.brands} brand and ${METRICOOL_FREE.postsPerMonth} scheduled posts a month, without LinkedIn or X`);
    expect(text("Metricool")).toContain(`$${METRICOOL_PLANS[0].monthly} a month for up to ${METRICOOL_PLANS[0].brands} brands`);
    expect(text("Publer")).toContain(`$${PUBLER_PLANS.business.one} a month for one account, with a ${PUBLER_TRIAL_DAYS}-day trial`);
    expect(text("Postiz")).toContain(`from $${POSTIZ_PLANS[0].price} a month for ${POSTIZ_PLANS[0].channels} channels`);
    expect(text("Blotato")).toContain(`the ${BLOTATO_TRIAL.days}-day trial leaves out the connection`);
    expect(text("Blotato")).toContain(`${BLOTATO_PLANS[0].name} is $${BLOTATO_PLANS[0].price} a month with ${BLOTATO_PLANS[0].accounts} accounts`);
    expect(text("Zernio")).toContain(`The first ${ZERNIO_FREE_ACCOUNTS} accounts are free, then $${ZERNIO_BANDS[0].perAccount} an account a month up to ten`);
    expect(ZERNIO_BANDS[0].to).toBe(10);
  });

  it("lists as free only the tools whose free plan includes the connection", () => {
    const items = free.blocks.flatMap((block) => ("list" in block ? block.list : []));
    expect(items.map((item) => plain(item).split(":")[0])).toEqual(["Post Social", "Zernio", "Buffer", "Metricool"]);
    expect(postTexts(post).join("\n")).toContain("Publer, Postiz and Blotato need a paid plan");
    for (const name of ["Post Social", "Buffer", "Metricool", "Zernio"]) expect(post.answer).toContain(name);
  });

  it("says where each rival is the better pick, and writes missing information as not listed", () => {
    const picks = pick.blocks.flatMap((block) => ("list" in block ? block.list : [])).map(plain).join("\n");
    for (const name of SCHEDULERS_LISTED) expect(picks).toContain(name);
    const gaps = missing.blocks.map((block) => ("p" in block ? block.p : "")).join("\n");
    expect(gaps).toContain("is not listed on");
    for (const page of ["https://later.com/pricing/", "https://sproutsocial.com/pricing/", "https://help.hootsuite.com/s/article/perch-mcp-connector", "https://help.hootsuite.com/s/article/parliament-mcp-connector"]) expect(gaps).toContain(`](${page})`);
    expect(plain(entries().get("Publer")!)).toContain("not listed");
  });
});

// The post on MCP servers gives each server's address, plans and prices. These keep the
// addresses well formed, the figures in step with the facts files and the price list, and the
// post from repeating the one on Claude and ChatGPT.
describe("the post on schedulers that have an MCP server", () => {
  const post = blogPost("social-media-schedulers-with-an-mcp-server")!;
  const [list, signIn, selfRun, missing, pick] = post.sections;
  const entries = () => {
    const found = new Map<string, string>();
    let name = "";
    for (const block of list.blocks) {
      if ("h3" in block) name = block.h3;
      else if ("p" in block && name) found.set(name, block.p);
    }
    return found;
  };
  const text = (name: string) => plain(entries().get(name)!);
  const hosts = (marked: string) => inline(marked).filter((part) => part.kind === "link").map((part) => (part as { href: string }).href).filter((href) => href.startsWith("https://")).map((href) => new URL(href).hostname);

  it("stays under 900 words and says the day it was checked", () => {
    expect(wordCount(post)).toBeLessThan(900);
    expect(post.answer).toContain(`Checked on ${MCP_SCHEDULERS_CHECKED}.`);
    expect(postDay(post.publishedAt)).toBe(MCP_SCHEDULERS_CHECKED);
  });

  it("gives every tool its own entry, in the order the answer names them", () => {
    expect([...entries().keys()]).toEqual([...MCP_SCHEDULERS]);
    expect(post.answer.startsWith("Ten ")).toBe(true);
    expect(MCP_SCHEDULERS.length).toBe(10);
    const named = MCP_SCHEDULERS.map((name) => post.answer.indexOf(name));
    expect(named.every((at) => at >= 0)).toBe(true);
    expect([...named].sort((a, b) => a - b)).toEqual(named);
  });

  it("opens each entry with the server's address, Post Social's like the rest", () => {
    expect(MCP_ADDRESSES["Post Social"]).toBe(MCP_URL);
    for (const name of MCP_SCHEDULERS) {
      const address = MCP_ADDRESSES[name];
      if (address === null) continue;
      const url = new URL(address);
      expect(url.protocol).toBe("https:");
      expect(entries().get(name)!.startsWith(`\`${address}\``), name).toBe(true);
    }
    // Vista Social prints no address: the entry says where to get it.
    expect(Object.entries(MCP_ADDRESSES).filter(([, address]) => address === null).map(([name]) => name)).toEqual(["Vista Social"]);
    expect(text("Vista Social").startsWith("You copy the address from inside the app.")).toBe(true);
    // Each rival's address is on that rival's own domain.
    const sites: Record<string, string> = { Buffer: "buffer.com", Metricool: "metricool.com", Zernio: "zernio.com", Typefully: "typefully.com", Postiz: "postiz.com", Blotato: "blotato.com", Publer: "publer.com", Ayrshare: "ayrshare.com" };
    for (const [name, site] of Object.entries(sites)) expect(new URL(MCP_ADDRESSES[name as keyof typeof MCP_ADDRESSES]!).hostname.endsWith(`.${site}`), name).toBe(true);
  });

  it("puts links to the tool's own site beside every rival's figures", () => {
    const sites: Record<string, string> = { Buffer: "buffer.com", Metricool: "metricool.com", Zernio: "zernio.com", Typefully: "typefully.com", Postiz: "postiz.com", Blotato: "blotato.com", Publer: "publer.com", "Vista Social": "vistasocial.com", Ayrshare: "ayrshare.com" };
    for (const [name, site] of Object.entries(sites)) {
      const sources = hosts(entries().get(name)!);
      expect(sources.length, name).toBeGreaterThanOrEqual(2);
      for (const host of sources) expect(host === site || host.endsWith(`.${site}`), `${name}: ${host}`).toBe(true);
    }
    const ours = inline(entries().get("Post Social")!).filter((part) => part.kind === "link").map((part) => (part as { href: string }).href);
    expect(ours).toEqual(["/pricing", "/docs/safety"]);
    expect(post.related!.map((page) => page.href)).toContain("/docs/connect");
  });

  it("states Post Social's price, networks, tools and request limit as the code has them", () => {
    const ours = text("Post Social");
    expect(ours).toContain(NETWORKS);
    expect(ours).toContain(`${FREE_ACCOUNTS} accounts, no card, then $${PRICE_BANDS[0].perAccount} an account a month, less from the eleventh`);
    expect(PRICE_BANDS[1].from).toBe(11);
    expect(PRICE_BANDS[1].perAccount).toBeLessThan(PRICE_BANDS[0].perAccount);
    expect(monthlyBill(FREE_ACCOUNTS).total).toBe(0);
    expect(monthlyBill(FREE_ACCOUNTS + 1).total).toBe(PRICE_BANDS[0].perAccount);
    expect(ours).toContain("More than 50 tools");
    expect(availableOperations({ analyticsPlatforms: ["instagram"], inbox: { all: true, workspaces: [] } }).length).toBeGreaterThan(50);
    const limits = readFileSync(path.resolve(__dirname, "../app/docs/limits/page.tsx"), "utf8");
    expect(limits).toContain(`{ what: "Per API key or connected AI app", limit: "${OUR_REQUESTS_PER_MINUTE} requests a minute" }`);
    expect(post.faq.map((item) => plain(item.a)).join("\n")).toContain(`Post Social accepts ${OUR_REQUESTS_PER_MINUTE} requests a minute from each connected app`);
    expect(PUBLIC_PATHS).toContain("/docs/limits");
    // The other figures in that answer come from the rivals' facts files.
    const limitsAnswer = post.faq.find((item) => item.q === "How many requests can an agent make?")!.a;
    expect(plain(limitsAnswer)).toContain(`Buffer's Free plan allows ${BUFFER_API_LIMITS.free.perDay} a day. Blotato takes ${BLOTATO_POSTS_PER_MINUTE} new posts a minute.`);
    expect(limitsAnswer).toContain(`](https://${BLOTATO_SOURCES.limits})`);
  });

  it("states each rival's plan as its comparison page does", () => {
    expect(text("Buffer")).toContain(`Free covers ${BUFFER_FREE.channels} channels with ${BUFFER_FREE.scheduledPerChannel} scheduled posts on each and ${BUFFER_API_LIMITS.free.perDay} requests a day`);
    expect(text("Buffer")).toContain(`$${BUFFER_ESSENTIALS[0].perChannel} a channel a month`);
    expect(text("Metricool")).toContain(`${METRICOOL_FREE.brands} brand and ${METRICOOL_FREE.postsPerMonth} scheduled posts a month, without LinkedIn or X`);
    expect(text("Metricool")).toContain(`$${METRICOOL_PLANS[0].monthly} a month for up to ${METRICOOL_PLANS[0].brands} brands`);
    expect(text("Zernio")).toContain(`the first ${ZERNIO_FREE_ACCOUNTS} accounts are free, then $${ZERNIO_BANDS[0].perAccount} an account a month up to ten`);
    expect(ZERNIO_BANDS[0].to).toBe(10);
    expect(text("Zernio")).toContain(`${ZERNIO_MCP.tools} tools cover posts on ${ZERNIO_MCP.platforms} platforms`);
    expect(text("Postiz")).toContain(`from $${POSTIZ_PLANS[0].price} a month for ${POSTIZ_PLANS[0].channels} channels`);
    expect(text("Blotato")).toContain(`the ${BLOTATO_TRIAL.days}-day trial leaves it out`);
    expect(text("Blotato")).toContain(`${BLOTATO_PLANS[0].name} is $${BLOTATO_PLANS[0].price} a month with ${BLOTATO_PLANS[0].accounts} accounts`);
    expect(text("Blotato")).toContain(`${BLOTATO_MCP.tools} tools publish to ${BLOTATO_MCP.platforms} platforms`);
    expect(text("Publer")).toContain(`$${PUBLER_PLANS.business.one} a month for one account, with a ${PUBLER_TRIAL_DAYS}-day trial`);
    expect(text("Vista Social")).toContain(`${VISTA_SOCIAL.plan} is $${VISTA_SOCIAL.yearly} billed yearly for ${VISTA_SOCIAL.profiles} profiles and ${VISTA_SOCIAL.users} users`);
    expect(text("Ayrshare")).toContain(`${AYRSHARE.tools} tools`);
    expect(text("Ayrshare")).toContain(`$${AYRSHARE.monthly} a month for ${AYRSHARE.profiles} profile.`);
  });

  it("names as free only the four listed first, and writes missing information as not listed", () => {
    const free = MCP_SCHEDULERS.slice(0, 4);
    expect(post.answer).toContain(`${free.slice(0, -1).join(", ")} and ${free[free.length - 1]} include it on a free plan`);
    for (const name of free) expect(text(name)).toMatch(/free|Free/);
    for (const name of ["Postiz", "Blotato", "Publer", "Vista Social"]) expect(text(name)).toMatch(/trial/);
    for (const name of ["Typefully", "Publer", "Vista Social", "Ayrshare"]) expect(text(name)).toContain("not listed");
    const gaps = missing.blocks.map((block) => ("p" in block ? block.p : "")).join("\n");
    expect(gaps).toContain("is not listed on");
    expect(gaps).toContain(`${HOOTSUITE.servers} servers`);
    for (const page of ["https://help.hootsuite.com/s/article/perch-mcp-connector", "https://help.hootsuite.com/s/article/parliament-mcp-connector", "https://later.com/social-media-ai-tools/", "https://sproutsocial.com/integrations/"]) expect(gaps).toContain(`](${page})`);
  });

  it("says how you sign in, which you can run yourself and where each tool is the better pick", () => {
    expect(plain(signIn.blocks.map((block) => ("p" in block ? block.p : "")).join(" "))).toContain("Vista Social lists the sign-in only");
    const own = selfRun.blocks.flatMap((block) => ("list" in block ? block.list : []));
    expect(own.map((item) => plain(item).split(":")[0])).toEqual(["Postiz", "Zernio", "Metricool"]);
    expect(selfRun.blocks.some((block) => "p" in block && block.p === `The other ${["zero", "one", "two", "three", "four", "five", "six", "seven"][MCP_SCHEDULERS.length - own.length]} list a hosted server only.`)).toBe(true);
    const picks = pick.blocks.flatMap((block) => ("list" in block ? block.list : [])).map(plain);
    expect(picks.length).toBe(MCP_SCHEDULERS.length);
    MCP_SCHEDULERS.forEach((name, index) => expect(picks[index].endsWith(`: ${name}.`) || picks[index].includes(`: ${name} or `), name).toBe(true));
  });

  it("stands on its own: no paragraph, list item or question is shared with the post on Claude and ChatGPT", () => {
    const other = blogPost("social-media-schedulers-inside-claude-or-chatgpt")!;
    const lines = (from: BlogPost) => new Set(postTexts(from).map(plain).filter((line) => line.split(/\s+/).length > 3));
    const theirs = lines(other);
    for (const line of lines(post)) expect(theirs.has(line), line).toBe(false);
    expect(post.related!.map((page) => page.href)).toContain(blogPath(other.slug));
  });
});
