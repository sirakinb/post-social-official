import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { IntegrationList } from "./integration-list";
import type { IntegrationRow } from "./types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./actions", () => ({ deleteIntegration: vi.fn(), mailchimpAudiences: vi.fn(), setIntegrationActive: vi.fn(), setMailchimpAudience: vi.fn() }));

const row = (extra: Partial<IntegrationRow>): IntegrationRow => ({
  id: "i1", kind: "beehiiv", name: "beehiiv: Weekly Letter", config: { publication_id: "pub_1", publication_name: "Weekly Letter" }, is_active: true,
  last_delivery_at: null, last_error: null, created_at: "2026-12-12T00:00:00Z", leads_sent: 12, leads_failed: 0, automations: 2, ...extra,
});

describe("IntegrationList", () => {
  it("shows each tool with its logo, where its leads go, how many arrived and its last problem", () => {
    render(
      <IntegrationList
        canEdit
        integrations={[
          row({}),
          row({ id: "i2", kind: "mailchimp", name: "Mailchimp: Newsletter", config: { audience_id: "aud1", audience_name: "Newsletter" }, is_active: false, leads_sent: 1, leads_failed: 3, automations: 1, last_error: "Mailchimp answered 500." }),
          // Connected before webhooks were taken off the page: still listed, and can be disconnected.
          row({ id: "i3", kind: "webhook", name: "Old webhook", config: { url: "https://hooks.example.com/x" }, leads_sent: 0, automations: 0 }),
        ]}
      />,
    );
    const [bee, mailchimp, hook] = screen.getAllByRole("listitem");
    expect(within(bee).getByAltText("beehiiv logo")).toHaveAttribute("src", "/icons/integrations/beehiiv.png");
    expect(within(bee).getByText("beehiiv · Weekly Letter")).toBeInTheDocument();
    expect(within(bee).getByText(/12 leads sent · used by 2 automations/)).toBeInTheDocument();
    expect(within(bee).getByText("On")).toBeInTheDocument();
    expect(within(mailchimp).getByAltText("Mailchimp logo")).toHaveAttribute("src", "/icons/integrations/mailchimp.svg");
    expect(within(mailchimp).getByText("Mailchimp · Newsletter")).toBeInTheDocument();
    expect(within(mailchimp).getByText(/1 lead sent · 3 didn’t arrive · used by 1 automation/)).toBeInTheDocument();
    expect(within(mailchimp).getByText("Last problem: Mailchimp answered 500.")).toBeInTheDocument();
    expect(within(mailchimp).getByRole("button", { name: "Turn on" })).toBeInTheDocument();
    expect(within(mailchimp).getByRole("button", { name: "Change audience" })).toBeInTheDocument();
    expect(within(hook).getByText("Webhook · https://hooks.example.com/x")).toBeInTheDocument();
    expect(within(hook).queryByRole("img")).toBeNull();
    expect(within(hook).getByRole("button", { name: "Disconnect" })).toBeInTheDocument();
    // Nothing on the page sends a test or adds a webhook.
    expect(screen.queryByRole("button", { name: "Send a test" })).toBeNull();
  });

  it("gives a reviewer the list without the buttons, and says so when nothing is connected", () => {
    const { rerender } = render(<IntegrationList canEdit={false} integrations={[row({})]} />);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<IntegrationList canEdit integrations={[]} />);
    expect(screen.getByText("Nothing connected yet")).toBeInTheDocument();
    expect(screen.getByText("Connect beehiiv or Mailchimp below.")).toBeInTheDocument();
  });
});
