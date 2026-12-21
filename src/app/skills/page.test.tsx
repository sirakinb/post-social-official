import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SKILL_PAGES, skillPath } from "@/lib/skill-pages";
import SkillsPage, { metadata } from "./page";

vi.mock("../fonts", () => ({ Fraunces: { variable: "font-fraunces" }, GeistPixelGrid: { variable: "font-pixel" } }));
vi.mock("../waitlist-action", () => ({ joinWaitlist: vi.fn(async () => ({ ok: true })) }));

describe("SkillsPage", () => {
  it("lists every skill with a button that copies its prompt and a link to read more", async () => {
    const user = userEvent.setup();
    render(<SkillsPage />);
    const main = screen.getByRole("main");
    expect(within(main).getByRole("heading", { level: 1, name: "Skills for your AI agent" })).toBeInTheDocument();
    const cards = within(main).getAllByRole("listitem");
    expect(cards).toHaveLength(SKILL_PAGES.length);

    const skill = SKILL_PAGES[0];
    const card = cards[0];
    expect(within(card).getByRole("heading", { level: 2, name: skill.name })).toBeInTheDocument();
    expect(within(card).getByText(skill.job)).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: skill.name })).toHaveAttribute("href", skillPath(skill.slug));
    expect(within(card).getByRole("link", { name: `Read about the ${skill.name} skill` })).toHaveAttribute("href", skillPath(skill.slug));

    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    const button = within(card).getByRole("button", { name: `Copy the ${skill.name} prompt` });
    expect(button).toHaveTextContent("Copy prompt");
    await user.click(button);
    expect(writeText).toHaveBeenCalledWith(skill.prompt);
    expect(button).toHaveTextContent("Copied");
  });

  it("needs no sign-up, and is linked from the footer of the public site", () => {
    render(<SkillsPage />);
    const main = screen.getByRole("main");
    expect(within(main).queryByLabelText(/email|password/i)).toBeNull();
    expect(main.textContent).toMatch(/no sign-up/);
    // A skill is a process for any kind of work, not only content.
    expect(within(main).getByText(/^A skill is a repeatable process that tells your AI agent how to do a piece of work\./)).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Resources" })).getByRole("link", { name: "Skills" })).toHaveAttribute("href", "/skills");
  });

  it("tells search engines its title and address", () => {
    expect(metadata.title).toBe("Skills for your AI agent · Post Social");
    expect(String(metadata.description).length).toBeLessThanOrEqual(160);
    expect(metadata.alternates).toMatchObject({ canonical: "https://www.postsocial.xyz/skills", types: { "text/markdown": "https://www.postsocial.xyz/markdown/skills" } });
  });
});
