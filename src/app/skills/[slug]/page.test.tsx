import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SKILL_PAGES } from "@/lib/skill-pages";
import SkillPageRoute, { dynamicParams, generateMetadata, generateStaticParams } from "./page";

vi.mock("../../fonts", () => ({ Fraunces: { variable: "font-fraunces" }, GeistPixelGrid: { variable: "font-pixel" } }));
vi.mock("../../waitlist-action", () => ({ joinWaitlist: vi.fn(async () => ({ ok: true })) }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

const SLUG = "ai-micro-drama";
const skill = SKILL_PAGES.find((item) => item.slug === SLUG)!;
const open = async (slug = SLUG) => render(await SkillPageRoute({ params: Promise.resolve({ slug }) }));

afterEach(() => vi.unstubAllEnvs());

describe("SkillPageRoute", () => {
  it("is built only for the skills that exist", async () => {
    expect(dynamicParams).toBe(false);
    expect(generateStaticParams()).toEqual(SKILL_PAGES.map((item) => ({ slug: item.slug })));
    await expect(open("no-such-skill")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("tells search engines the title, the address and what the page is", async () => {
    const metadata = await generateMetadata({ params: Promise.resolve({ slug: SLUG }) });
    expect(metadata.title).toBe("Make your own AI micro drama: a skill for your AI agent · Post Social");
    expect(metadata.description).toBe(skill.description);
    expect(metadata.alternates).toMatchObject({ canonical: "https://www.postsocial.xyz/skills/ai-micro-drama", types: { "text/markdown": "https://www.postsocial.xyz/markdown/skills/ai-micro-drama" } });
    const { container } = await open();
    const data = JSON.parse(container.querySelector('script[type="application/ld+json"]')!.textContent!);
    expect(data["@graph"].map((node: { "@type": string }) => node["@type"])).toEqual(["TechArticle", "BreadcrumbList", "FAQPage", "Organization"]);
  });

  it("copies the whole prompt from the top of the page, with no sign-in", async () => {
    const user = userEvent.setup();
    await open();
    const main = screen.getByRole("main");
    expect(within(main).getByRole("heading", { level: 1, name: "Make your own AI micro drama" })).toBeInTheDocument();
    expect(within(main).queryByLabelText(/email|password/i)).toBeNull();
    expect(within(main).getByText(skill.pasteInto)).toBeInTheDocument();

    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    const buttons = within(main).getAllByRole("button", { name: "Copy the AI micro drama prompt" });
    // One under the title and one beside the prompt's text.
    expect(buttons).toHaveLength(2);
    await user.click(buttons[0]);
    expect(writeText).toHaveBeenCalledWith(skill.prompt);
    expect(buttons[0]).toHaveTextContent("Copied");
    expect(buttons[1]).toHaveTextContent("Copy prompt");
  });

  it("shows the prompt in full, so people can read what they paste", async () => {
    const { container } = await open();
    expect(container.querySelector("pre")!.textContent).toBe(skill.prompt);
    expect(skill.prompt).toMatch(/^You are my production crew for an AI micro drama/);
    expect(skill.prompt).toMatch(/Begin by asking me what I have set up\.$/);
  });

  it("explains the skill in its sections, then the prompt, then four questions", async () => {
    await open();
    const main = screen.getByRole("main");
    const headings = within(main).getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual([...skill.sections.map((section) => section.heading), "The prompt", "Questions and answers"]);
    // The contents list links to each of them.
    const contents = within(main).getByRole("navigation", { name: "On this page" });
    expect(within(contents).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([...skill.sections.map((section) => `#${section.id}`), "#the-prompt", "#questions"]);
    for (const item of skill.faq) expect(within(main).getByRole("heading", { level: 3, name: item.q })).toBeInTheDocument();
    expect(within(main).getByRole("navigation", { name: "Breadcrumb" })).toHaveTextContent("HomeSkills");
  });

  it("has one call to action, for the part Post Social does", async () => {
    vi.stubEnv("PUBLIC_SIGNUP", "on");
    await open();
    const main = screen.getByRole("main");
    const cta = within(main).getByRole("link", { name: skill.cta.button });
    expect(cta).toHaveAttribute("href", "/beta/signup");
    // Every other link in the page's body goes somewhere on this page, to the list or home,
    // or to the Instagram account of the series the skill comes from.
    const others = within(main).getAllByRole("link").filter((link) => link !== cta);
    for (const link of others) expect(link.getAttribute("href")).toMatch(/^(#[a-z-]+|\/|\/skills|https:\/\/www\.instagram\.com\/sirakinb\/)$/);
    expect(within(main).getByRole("link", { name: "@sirakinb" })).toHaveAttribute("href", "https://www.instagram.com/sirakinb/");
  });

  it("offers the waitlist instead while sign-up is closed", async () => {
    vi.stubEnv("PUBLIC_SIGNUP", "");
    await open();
    const main = screen.getByRole("main");
    expect(within(main).queryByRole("link", { name: skill.cta.button })).toBeNull();
    expect(within(screen.getByRole("complementary", { name: "Try Post Social" })).getAllByRole("button").length).toBeGreaterThan(0);
  });
});
