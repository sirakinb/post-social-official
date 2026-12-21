import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import pkg from "../../../../cli/package.json";
import CliPage from "./page";

it("shows how to run the command line tool from npm, sign in and list every command", () => {
  render(<CliPage />);
  expect(screen.getByRole("heading", { level: 1, name: "Command line" })).toBeInTheDocument();
  // The page names the package that cli/package.json publishes.
  expect(pkg.name).toBe("postsocial");
  expect(screen.getByRole("link", { name: "postsocial" })).toHaveAttribute("href", "https://www.npmjs.com/package/postsocial");
  const commands = document.querySelector("pre")!.textContent!;
  for (const line of ["npx postsocial login", "npx postsocial help", "npx postsocial create-post --help"]) expect(commands).toContain(line);
  // The example date must not be in the past for long.
  expect(commands).toContain("--scheduled-at 2027-01-15T15:00:00Z");
  expect(screen.getByText(/npm install -g postsocial/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "tools your AI agent gets" })).toHaveAttribute("href", "/docs/tools");
});
