import { fireEvent, render, screen } from "@testing-library/react";
import posthog from "posthog-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AppErrorPage from "./beta/(app)/error";
import ErrorPage from "./error";
import GlobalErrorPage from "./global-error";

vi.mock("posthog-js", () => ({ default: { __loaded: true, captureException: vi.fn() } }));

describe("the crash pages", () => {
  beforeEach(() => vi.mocked(posthog.captureException).mockClear());

  for (const [name, Page] of [["public pages", ErrorPage], ["app pages", AppErrorPage], ["the whole site", GlobalErrorPage]] as const) {
    it(`${name}: say what to do and never show the error itself`, () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined); // <html> inside the test's <div>
      const retry = vi.fn();
      const error = new Error("relation secret_table does not exist");
      render(<Page error={error} retry={retry} />);
      expect(screen.getByRole("heading").textContent).toBe("This page didn't load");
      expect(screen.getByRole("link", { name: "support@postsocial.xyz" }).getAttribute("href")).toBe("mailto:support@postsocial.xyz");
      expect(document.body.textContent).not.toContain("secret_table");
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(retry).toHaveBeenCalledOnce();
      expect(posthog.captureException).toHaveBeenCalledWith(error, { page_crashed: true });
    });
  }

  it("leaves out errors our server already reported", () => {
    render(<ErrorPage error={Object.assign(new Error("x"), { digest: "123" })} retry={() => undefined} />);
    expect(posthog.captureException).not.toHaveBeenCalled();
  });
});
