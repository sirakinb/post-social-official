import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CODE_FRESH_MS, GoogleButton, GoogleFailureNote, rejectedCodeMessage, SignUpForm } from "./forms";

const google = vi.hoisted(() => ({ start: vi.fn(), track: vi.fn() }));
const actions = vi.hoisted(() => ({
  signUp: vi.fn(async () => ({ step: "verify", email: "ada@example.com", notice: "We sent a code.", sentAt: Date.now() })),
  verifyEmailCode: vi.fn(async () => ({ step: "verify", email: "ada@example.com", codeRejected: true, at: Date.now() })),
  resendEmailCode: vi.fn(async () => ({ step: "verify", email: "ada@example.com", notice: "We sent a new code to ada@example.com.", sentAt: Date.now(), at: Date.now() + 1 })),
}));
vi.mock("./actions", () => ({ ...actions, signIn: vi.fn(), requestPasswordReset: vi.fn(), completePasswordReset: vi.fn(), startGoogleSignIn: google.start }));
vi.mock("@/components/analytics/identify", () => ({ track: google.track }));

describe("rejectedCodeMessage", () => {
  it("calls a fresh code a typo and an old one expired", () => {
    const now = Date.now();
    expect(rejectedCodeMessage(now - 60_000, now)).toBe("That code doesn't match. Check the email and try again.");
    expect(rejectedCodeMessage(now - CODE_FRESH_MS - 1000, now)).toMatch(/^That code has expired/);
    expect(rejectedCodeMessage(undefined, now)).toMatch(/doesn't match/);
  });
});

describe("SignUpForm", () => {
  it("explains a short password in its own words, without sending anything", async () => {
    render(<SignUpForm />);
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "short1" } });
    await act(async () => fireEvent.submit(screen.getByRole("button", { name: "Create free account" }).closest("form")!));
    expect(screen.getByRole("alert")).toHaveTextContent("Use at least 12 characters.");
    expect(actions.signUp).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Password")).not.toHaveAttribute("minlength");
  });

  it("then asks for the code, says where it went, and offers a new one", async () => {
    render(<SignUpForm />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ada" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ada@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "a-good-password-1" } });
    await act(async () => fireEvent.submit(screen.getByRole("button", { name: "Create free account" }).closest("form")!));
    expect(await screen.findByText(/We sent a 6-digit code to/)).toHaveTextContent("We sent a 6-digit code to ada@example.com.");

    fireEvent.change(screen.getByLabelText("Code from the email"), { target: { value: "123456" } });
    await act(async () => fireEvent.submit(screen.getByRole("button", { name: "Confirm email" }).closest("form")!));
    expect(await screen.findByRole("alert")).toHaveTextContent("That code doesn't match. Check the email and try again.");

    await act(async () => fireEvent.submit(screen.getByRole("button", { name: "Send a new code" }).closest("form")!));
    expect(await screen.findByRole("status")).toHaveTextContent("We sent a new code to ada@example.com.");
  });
});

describe("GoogleButton", () => {
  it("says Google is opening, and stays usable meanwhile", async () => {
    let opened = () => {};
    google.start.mockImplementation(() => new Promise<void>((resolve) => { opened = resolve; }));
    render(<GoogleButton next="/beta/authorize?client_id=claude" />);
    const button = screen.getByRole("button", { name: "Continue with Google" });
    await act(async () => fireEvent.submit(button.closest("form")!));
    expect(button).toHaveTextContent("Opening Google…");
    expect(button).toBeEnabled();
    expect((google.start.mock.calls[0][0] as FormData).get("next")).toBe("/beta/authorize?client_id=claude");
    await act(async () => opened());
    expect(button).toHaveTextContent("Continue with Google");
  });

  it("notes why a try failed, once, with the reason only", () => {
    const { rerender } = render(<GoogleFailureNote reason="google-cancelled" />);
    rerender(<GoogleFailureNote reason="google-cancelled" />);
    expect(google.track.mock.calls).toEqual([["google_sign_in_failed", { reason: "google-cancelled" }]]);
  });
});
