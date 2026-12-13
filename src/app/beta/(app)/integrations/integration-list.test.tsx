import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { IntegrationList } from "./integration-list";
import type { IntegrationRow } from "./types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./actions", () => ({ deleteIntegration: vi.fn(), setIntegrationActive: vi.fn(), testIntegration: vi.fn() }));

const row = (extra: Partial<IntegrationRow>): IntegrationRow => ({
  id: "i1", kind: "beehiiv", name: "beehiiv: Weekly Letter", config: { publication_id: "pub_1", publication_name: "Weekly Letter" }, is_active: true,
  last_delivery_at: null, last_error: null, created_at: "2026-12-12T00:00:00Z", leads_sent: 12, leads_failed: 0, automations: 2, ...extra,
});

describe("IntegrationList", () => {
  it("shows each tool with where its leads go, how many arrived and its last problem", () => {
    render(<IntegrationList canEdit integrations={[row({}), row({ id: "i2", kind: "webhook", name: "Zapier", config: { url: "https://hooks.zapier.com/x" }, is_active: false, leads_sent: 1, leads_failed: 3, automations: 1, last_error: "The address answered 500." })]} />);
    const [bee, hook] = screen.getAllByRole("listitem");
    expect(within(bee).getByText("beehiiv · Weekly Letter")).toBeInTheDocument();
    expect(within(bee).getByText(/12 leads sent · used by 2 automations/)).toBeInTheDocument();
    expect(within(bee).getByText("On")).toBeInTheDocument();
    // beehiiv takes no tests: a test would add a made-up subscriber.
    expect(within(bee).queryByRole("button", { name: "Send a test" })).toBeNull();
    expect(within(hook).getByText("Webhook · https://hooks.zapier.com/x")).toBeInTheDocument();
    expect(within(hook).getByText(/1 lead sent · 3 didn’t arrive · used by 1 automation/)).toBeInTheDocument();
    expect(within(hook).getByText("Last problem: The address answered 500.")).toBeInTheDocument();
    expect(within(hook).getByRole("button", { name: "Turn on" })).toBeInTheDocument();
    expect(within(hook).getByRole("button", { name: "Send a test" })).toBeDisabled();
  });

  it("gives a reviewer the list without the buttons, and says so when nothing is connected", () => {
    const { rerender } = render(<IntegrationList canEdit={false} integrations={[row({})]} />);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<IntegrationList canEdit integrations={[]} />);
    expect(screen.getByText("Nothing connected yet")).toBeInTheDocument();
    expect(screen.getByText("Connect beehiiv, or add a webhook to reach any other tool.")).toBeInTheDocument();
  });
});
