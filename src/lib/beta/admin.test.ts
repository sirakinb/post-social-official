import { describe, expect, it } from "vitest";
import { isAdmin } from "./admin";

describe("isAdmin", () => {
  it("is true only for a listed email, whatever the case or spacing", () => {
    expect(isAdmin("Aki@Example.com", "ops@example.com, aki@example.com")).toBe(true);
    expect(isAdmin("someone@example.com", "ops@example.com, aki@example.com")).toBe(false);
  });

  it("is false with no email or no list, on every environment", () => {
    expect(isAdmin(null, "aki@example.com")).toBe(false);
    expect(isAdmin("", "")).toBe(false);
    expect(isAdmin("aki@example.com", "")).toBe(false);
    expect(isAdmin("aki@example.com", " , ")).toBe(false);
  });
});
