import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DOCS_PAGES, searchDocs } from "@/lib/docs-nav";
import { AUTOMATION_PRICES } from "@/lib/pricing";
import { TRIGGER_UI } from "@/app/beta/(app)/inbox/automations/triggers";
import AutomationsPage from "./page";

describe("AutomationsPage", () => {
  it("explains automations, the steps, where emails go and the download", () => {
    render(<AutomationsPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Automations" })).toBeInTheDocument();
    for (const name of ["Where it works", "What starts an automation", "Set one up", "Steps before they get the link", "Where collected emails go", "See how each person got on", "Download your emails", "Ask your AI agent", "What it costs"]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
    }
    // The wording people see in the app, so the page and the app name things the same way.
    for (const words of ["Waiting for their tap", "Asked to follow", "Asked for their email", "Got the links"]) expect(screen.getByText(words)).toBeInTheDocument();
    for (const column of ["email", "handle", "name", "platform", "account", "tags", "first_seen"]) expect(screen.getByText(column)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`first ${AUTOMATION_PRICES.freePeople} people each month are free`))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "automated DMs in pricing and billing" })).toHaveAttribute("href", "/docs/billing#automations");
  });

  // The words the form uses for each way an automation can start (inbox/automations/triggers.ts).
  it("names every way an automation can start, as the form does", () => {
    render(<AutomationsPage />);
    expect(screen.getByText(/Starts when someone/)).toBeInTheDocument();
    for (const option of Object.values(TRIGGER_UI).map((t) => t.option)) {
      expect(document.body.textContent!.toLowerCase(), option).toContain(option.toLowerCase());
    }
  });

  it("offers only the tools that can be connected", () => {
    render(<AutomationsPage />);
    expect(document.body.textContent).toMatch(/beehiiv/);
    expect(document.body.textContent).toMatch(/Mailchimp/);
    expect(document.body.textContent).not.toMatch(/webhook|zapier/i);
  });

  it("is in the docs map and its search", () => {
    expect(DOCS_PAGES.map((page) => page.href)).toContain("/docs/automations");
    for (const query of ["beehiiv", "mailchimp", "comment dm", "follow email", "story reply", "story mention"]) expect(searchDocs(query).map((page) => page.href)).toContain("/docs/automations");
  });
});
