import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConsentForm } from "./consent-form";

// Never resolves with a redirect, so the test page is not sent anywhere.
const actions = vi.hoisted(() => ({ decide: vi.fn(async () => ({ ok: false as const, error: "stopped for the test" })) }));
vi.mock("./actions", () => actions);

const params = { client_id: "psc_x", redirect_uri: "https://platform.muse.ai/oauth/credential-test/callback" };
const workspaces = [{ id: "w1", name: "Studio", role: "owner" }];
const form = (extra: { readOnlyAsked?: boolean; readOnlyOffered?: boolean } = {}) =>
  render(<ConsentForm params={params} clientName="Muse" readOnlyAsked={extra.readOnlyAsked ?? false} readOnlyOffered={extra.readOnlyOffered ?? true} workspaces={workspaces} />);

describe("ConsentForm", () => {
  beforeEach(() => actions.decide.mockClear());

  it("starts on Read and post, and says everything that allows, sends included", async () => {
    form();
    expect(screen.getByLabelText("Access")).toHaveValue("full");
    expect(screen.getByText("Publish and schedule posts when you ask it to")).toBeInTheDocument();
    expect(screen.getByText("Disconnect a social account")).toBeInTheDocument();
    expect(screen.getByText(/reply to comments and DMs/)).toBeInTheDocument();
    expect(screen.getByText(/monthly limits/)).toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Allow Muse" })));
    expect(actions.decide).toHaveBeenCalledWith(params, "w1", true, false);
  });

  it("lets the person choose Read only, shows what that means, and sends the choice", async () => {
    form();
    fireEvent.change(screen.getByLabelText("Access"), { target: { value: "read" } });
    expect(screen.queryByText("Publish and schedule posts when you ask it to")).not.toBeInTheDocument();
    expect(screen.getByText("Publish, schedule, edit or delete anything")).toBeInTheDocument();
    expect(screen.getByText("Reply to comments or send DMs")).toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Allow Muse" })));
    expect(actions.decide).toHaveBeenCalledWith(params, "w1", true, true);
  });

  it("offers nothing wider when the app asked for read access alone", async () => {
    form({ readOnlyAsked: true });
    expect(screen.queryByLabelText("Access")).not.toBeInTheDocument();
    expect(screen.getByText("Publish, schedule, edit or delete anything")).toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Allow Muse" })));
    expect(actions.decide).toHaveBeenCalledWith(params, "w1", true, true);
  });

  it("hides the choice when the API behind the page would ignore it", async () => {
    form({ readOnlyOffered: false });
    expect(screen.queryByLabelText("Access")).not.toBeInTheDocument();
    expect(screen.getByText("Publish and schedule posts when you ask it to")).toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Allow Muse" })));
    expect(actions.decide).toHaveBeenCalledWith(params, "w1", true, false);
  });
});
