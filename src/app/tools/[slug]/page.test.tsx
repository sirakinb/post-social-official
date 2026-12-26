import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FREE_TOOLS, toolName, toolPath } from "@/lib/free-tools";
import FreeToolPage, { dynamicParams, generateMetadata, generateStaticParams } from "./page";

vi.mock("../../fonts", () => ({ Fraunces: { variable: "font-fraunces" }, GeistPixelGrid: { variable: "font-pixel" } }));
vi.mock("../../waitlist-action", () => ({ joinWaitlist: vi.fn(async () => ({ ok: true })) }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

const SLUG = "instagram-bio-generator";
const tool = FREE_TOOLS.find((item) => item.slug === SLUG)!;
const open = async (slug = SLUG) => render(await FreeToolPage({ params: Promise.resolve({ slug }) }));

// The links to the other tools, near the end. They are not results, sources or buttons.
const related = () => screen.getByRole("region", { name: "Related pages" });
const results = () => screen.getAllByRole("list").find((list) => !related().contains(list))!;

afterEach(() => vi.unstubAllEnvs());

describe("FreeToolPage", () => {
  it("is built only for the tools that exist", async () => {
    expect(dynamicParams).toBe(false);
    expect(generateStaticParams()).toEqual(FREE_TOOLS.map((item) => ({ slug: item.slug })));
    await expect(open("no-such-tool")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("tells search engines the title, the address and what the page is", async () => {
    const metadata = await generateMetadata({ params: Promise.resolve({ slug: SLUG }) });
    expect(metadata.title).toBe("Free Instagram bio generator · Post Social");
    expect(metadata.description).toBe(tool.description);
    expect(metadata.alternates).toMatchObject({ canonical: "https://www.postsocial.xyz/tools/instagram-bio-generator", types: { "text/markdown": "https://www.postsocial.xyz/markdown/tools/instagram-bio-generator" } });
    const { container } = await open();
    const data = JSON.parse(container.querySelector('script[type="application/ld+json"]')!.textContent!);
    expect(data["@graph"].map((node: { "@type": string }) => node["@type"])).toEqual(["WebApplication", "BreadcrumbList", "FAQPage", "Organization"]);
  });

  it("writes bios from the answers with no sign-in, each with its count and a copy button", async () => {
    const user = userEvent.setup();
    await open();
    expect(screen.getByRole("heading", { level: 1, name: "Instagram bio generator" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Your bios" })).toBeNull();

    const form = screen.getByRole("form", { name: "Instagram bio generator" });
    expect(within(form).queryByLabelText(/email|password/i)).toBeNull();
    await user.type(within(form).getByLabelText("What you do"), "Wedding photographer");
    await user.type(within(form).getByLabelText(/Who it's for/), "couples in Austin");
    await user.type(within(form).getByLabelText(/What people should do next/), "Book a free call below");
    await user.click(within(form).getByRole("button", { name: "Write my bios" }));

    expect(screen.getByRole("heading", { name: "Your bios" })).toBeInTheDocument();
    const bios = within(results()).getAllByRole("listitem");
    expect(bios.length).toBeGreaterThanOrEqual(4);
    expect(within(bios[0]).getByText("Stacked lines")).toBeInTheDocument();
    expect(bios[0].textContent).toContain("Wedding photographer\nFor couples in Austin\nBook a free call below");
    expect(within(bios[0]).getByText("65 of 150 characters")).toBeInTheDocument();

    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    await user.click(within(bios[0]).getByRole("button", { name: "Copy the Stacked lines bio" }));
    expect(writeText).toHaveBeenCalledWith("Wedding photographer\nFor couples in Austin\nBook a free call below");
    expect(within(bios[0]).getByRole("button", { name: "Copy the Stacked lines bio" })).toHaveTextContent("Copied");
  });

  it("keeps the answers inside what a bio has room for", async () => {
    await open();
    expect(screen.getByLabelText("What you do")).toBeRequired();
    expect(screen.getByLabelText("What you do")).toHaveAttribute("maxlength", "40");
    expect(screen.getByLabelText(/One thing worth knowing/)).not.toBeRequired();
  });

  it("has the explainer under the tool, then the four questions", async () => {
    await open();
    const main = screen.getByRole("main");
    const headings = within(main).getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual(["How the Instagram bio generator works", "Questions and answers", "Related pages"]);
    for (const paragraph of tool.explainer.paragraphs) expect(within(main).getByText(paragraph)).toBeInTheDocument();
    const form = screen.getByRole("form", { name: "Instagram bio generator" });
    expect(form.compareDocumentPosition(screen.getByRole("heading", { name: "How the Instagram bio generator works" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(main).getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual(tool.faq.map((item) => item.q));
    expect(within(main).getByRole("link", { name: "Instagram's Help Center" })).toHaveAttribute("href", tool.limitSource);
  });

  it("has one call to action, to schedule posts in Post Social", async () => {
    vi.stubEnv("PUBLIC_SIGNUP", "on");
    await open();
    const main = screen.getByRole("main");
    const cta = within(main).getByRole("link", { name: "Schedule your posts in Post Social" });
    expect(cta).toHaveAttribute("href", "/beta/signup");
    // Every other link in the page's body is a source in an answer or a related page, not a second button.
    const others = within(main).getAllByRole("link").filter((link) => link !== cta && !related().contains(link));
    for (const link of others) expect(link.getAttribute("href")).toMatch(/^https:\/\/(help\.instagram\.com|techcrunch\.com)\//);
    expect(within(main).queryByRole("link", { name: "Start for free" })).toBeNull();
  });

  it("offers the waitlist instead while sign-up is closed", async () => {
    vi.stubEnv("PUBLIC_SIGNUP", "");
    await open();
    const main = screen.getByRole("main");
    expect(within(main).queryByRole("link", { name: "Schedule your posts in Post Social" })).toBeNull();
    expect(within(screen.getByRole("complementary", { name: "Try Post Social" })).getAllByRole("button").length).toBeGreaterThan(0);
  });

  it("makes no claims about user counts, and never calls the tool AI", async () => {
    await open();
    expect(screen.getByRole("main").textContent).not.toMatch(/\bAI-powered\b|\bAI bio\b|trusted by|\d[\d,]* (users|creators|people)/i);
  });

  it.each(FREE_TOOLS.map((item) => [item.slug, item] as const))("%s works the same way: the tool, the explainer, four questions, one call to action", async (slug, item) => {
    vi.stubEnv("PUBLIC_SIGNUP", "on");
    const user = userEvent.setup();
    await open(slug);
    const name = toolName(item);
    expect(screen.getByRole("heading", { level: 1, name })).toBeInTheDocument();

    const form = screen.getByRole("form", { name });
    await user.type(within(form).getAllByRole("textbox")[0], "Wedding photographer");
    await user.type(within(form).getAllByRole("textbox")[1], "couples in Austin");
    await user.type(within(form).getAllByRole("textbox")[3], "Book a free call below");
    await user.click(within(form).getByRole("button", { name: `Write my ${item.field}s` }));
    expect(screen.getByRole("heading", { name: `Your ${item.field}s` })).toBeInTheDocument();
    const written = within(results()).getAllByRole("listitem");
    expect(written.length).toBeGreaterThanOrEqual(3);
    for (const bio of written) {
      const [, used, of] = bio.textContent!.match(/(\d+) of (\d+) characters/)!;
      expect(Number(of)).toBe(item.limit);
      expect(Number(used)).toBeLessThanOrEqual(item.limit);
    }

    const main = screen.getByRole("main");
    expect(within(main).getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual([`Your ${item.field}s`, item.explainer.heading, "Questions and answers", "Related pages"]);
    expect(within(main).getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual(item.faq.map((question) => question.q));
    // One call to action. Every other link is a source in an answer, or one of the related pages.
    const cta = within(main).getByRole("link", { name: item.cta.button });
    expect(cta).toHaveAttribute("href", "/beta/signup");
    for (const link of within(main).getAllByRole("link").filter((other) => other !== cta && !related().contains(other))) expect(link.getAttribute("href")).toMatch(/^https:\/\//);
    // The related pages are every other tool and the connect guides, just above the call to action.
    const links = within(related()).getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(links).toEqual([...FREE_TOOLS.filter((other) => other.slug !== slug).map((other) => toolPath(other.slug)), "/connect"]);
    expect(related().compareDocumentPosition(screen.getByRole("complementary", { name: "Try Post Social" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Questions and answers" }).compareDocumentPosition(related()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(main.textContent).not.toMatch(/\bAI-powered\b|\bAI (bio|headline)\b|trusted by|accounts are free|\d[\d,]* (users|creators|people)/i);
  });

  it("uses LinkedIn's own words for its boxes, and says Twitter beside X", async () => {
    await open("linkedin-headline-generator");
    expect(screen.getByLabelText(/Who you help/)).toHaveAttribute("placeholder", "B2B software teams");
    expect(screen.getByLabelText(/What you're open to/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Who it's for/)).toBeNull();
    const metadata = await generateMetadata({ params: Promise.resolve({ slug: "x-bio-generator" }) });
    expect(metadata.title).toBe("Free X (Twitter) bio generator · Post Social");
  });
});
