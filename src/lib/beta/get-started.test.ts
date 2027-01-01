import { describe, expect, it } from "vitest";
import { stepsDone } from "./get-started";

// Reading the steps is covered in workspace.test.ts; what counts as done is the API's rule
// (backend/lib/api/pages.ts).
describe("stepsDone", () => {
  it("counts the steps that are done", () => {
    expect(stepsDone({ account: false, ai: false, post: false })).toBe(0);
    expect(stepsDone({ account: true, ai: false, post: true })).toBe(2);
    expect(stepsDone({ account: true, ai: true, post: true })).toBe(3);
  });
});
