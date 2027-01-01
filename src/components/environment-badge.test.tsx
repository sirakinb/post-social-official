import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EnvironmentBadge, resolveAppEnv } from "./environment-badge";

describe("EnvironmentBadge", () => {
  it("shows the environment and the API it runs on outside production", () => {
    render(<EnvironmentBadge appEnv="preview" apiUrl="https://api-dev.postsocial.xyz/auth" />);
    expect(screen.getByRole("status")).toHaveTextContent("preview · AWS api-dev.postsocial.xyz");
  });

  it("renders nothing in production", () => {
    const { container } = render(
      <EnvironmentBadge appEnv="production" apiUrl="https://api.postsocial.xyz/auth" />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("says so when no backend is set", () => {
    render(<EnvironmentBadge appEnv="preview" apiUrl={null} />);
    expect(screen.getByRole("status")).toHaveTextContent("preview · no backend set");
  });

  it("renders from environment variables when no props are passed", () => {
    // Test runs have no NEXT_PUBLIC_APP_ENV and NODE_ENV=test, so this is a non-production badge.
    render(<EnvironmentBadge />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });
});

describe("resolveAppEnv", () => {
  it("prefers the explicit app environment", () => {
    expect(resolveAppEnv("development", "production", "production")).toBe("development");
  });

  it("falls back to the Vercel environment", () => {
    expect(resolveAppEnv(undefined, "preview", "production")).toBe("preview");
    expect(resolveAppEnv("", "production", "production")).toBe("production");
  });

  it("treats a production build with no other signal as production", () => {
    expect(resolveAppEnv(undefined, undefined, "production")).toBe("production");
  });

  it("treats local development as development", () => {
    expect(resolveAppEnv(undefined, undefined, "development")).toBe("development");
  });
});
