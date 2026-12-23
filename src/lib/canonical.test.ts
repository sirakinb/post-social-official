import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { PUBLIC_PATHS } from "./public-pages";

// Every public page names its main address, so Google never has to guess which copy counts.
it("every public page with a file of its own sets a canonical address", () => {
  const missing = PUBLIC_PATHS.map((path) => `src/app${path === "/" ? "" : path}/page.tsx`).filter((file) => existsSync(file) && !readFileSync(file, "utf8").includes("canonical"));
  expect(missing).toEqual([]);
});
