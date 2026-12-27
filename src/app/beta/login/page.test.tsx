import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import BetaLoginPage, { metadata } from "./page";

vi.mock("../forms", () => ({ SignInForm: () => null, GoogleButton: ({ next }: { next?: string }) => <p data-next={next}>google</p>, GoogleFailureNote: ({ reason }: { reason: string }) => <p>noted {reason}</p>, OrDivider: () => null }));

afterEach(() => vi.unstubAllEnvs());

describe("BetaLoginPage", () => {
  it("uses plain product copy, with no talk of a new version or backend", async () => {
    const { container } = render(await BetaLoginPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("heading", { name: "Sign in to Post Social" })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/new version|new backend|the new Post Social/i);
    expect(metadata.title).toBe("Sign in · Post Social");
  });
  it("stays invite-only, with no Google button, on InsForge's sign-in", async () => {
    vi.stubEnv("PUBLIC_SIGNUP", "");
    vi.stubEnv("SIGN_IN_URL", "");
    const { container } = render(await BetaLoginPage({ searchParams: Promise.resolve({}) }));
    expect(container.textContent).toMatch(/invite-only/);
    expect(screen.queryByText("google")).not.toBeInTheDocument();
  });
  it("is email only on InsForge's sign-in, even with sign-up open", async () => {
    vi.stubEnv("PUBLIC_SIGNUP", "on");
    vi.stubEnv("SIGN_IN_URL", "");
    const { container } = render(await BetaLoginPage({ searchParams: Promise.resolve({}) }));
    expect(screen.queryByText("google")).not.toBeInTheDocument();
    expect(container.textContent).toMatch(/Sign in with your email and password/);
    expect(container.textContent).not.toMatch(/invite-only/);
  });
  it("offers Google with our own sign-in, also while invite-only, unless switched off", async () => {
    vi.stubEnv("SIGN_IN_URL", "https://api.postsocial.test/auth");
    for (const signup of ["on", ""]) {
      vi.stubEnv("PUBLIC_SIGNUP", signup);
      const { container, unmount } = render(await BetaLoginPage({ searchParams: Promise.resolve({}) }));
      expect(screen.getByText("google")).toBeInTheDocument();
      expect(container.textContent).toMatch(/Sign in with Google or your email and password/);
      unmount();
    }
    vi.stubEnv("GOOGLE_SIGN_IN", "off");
    render(await BetaLoginPage({ searchParams: Promise.resolve({}) }));
    expect(screen.queryByText("google")).not.toBeInTheDocument();
  });

  it("after a failed Google try, keeps where the person was headed and notes why", async () => {
    vi.stubEnv("SIGN_IN_URL", "https://api.postsocial.test/auth");
    const next = "/beta/authorize?client_id=claude";
    const { unmount } = render(await BetaLoginPage({ searchParams: Promise.resolve({ error: "google-cancelled", next }) }));
    expect(screen.getByText("google")).toHaveAttribute("data-next", next);
    expect(screen.getByText("noted google-cancelled")).toBeInTheDocument();
    unmount();
    render(await BetaLoginPage({ searchParams: Promise.resolve({ error: "made-up" }) }));
    expect(screen.queryByText(/^noted/)).not.toBeInTheDocument();
  });
});
