import { describe, expect, it } from "vitest";
import {
  GOOGLE_CALLBACK,
  googleErrorMessage,
  googleFailedPath,
  isPublicBetaPath,
  isSignedOutOnlyPath,
  passwordProblem,
  resetErrorMessage,
  safeNextPath,
  signInErrorMessage,
  SIGNUP_SERVICE_PROBLEM,
  signUpErrorMessage,
  signUpFailureLog,
  signupOpen,
  needsEmailVerification,
  verifyErrorMessage,
} from "./auth-rules";

describe("safeNextPath", () => {
  it("keeps paths inside the new app, with their query", () => {
    expect(safeNextPath("/beta")).toBe("/beta");
    expect(safeNextPath("/beta/posts?status=draft")).toBe("/beta/posts?status=draft");
  });

  it("falls back to the new app home for anything else", () => {
    for (const next of [
      null,
      undefined,
      "",
      "https://evil.example/beta",
      "//evil.example/beta",
      "/\\evil.example",
      "/app",
      "/betamax",
      "/beta/../app",
      "javascript:alert(1)",
      "/beta/login",
      "/beta/reset-password",
    ]) {
      expect(safeNextPath(next), String(next)).toBe("/beta");
    }
  });
});

describe("isPublicBetaPath", () => {
  it("allows only the sign-in and reset pages", () => {
    expect(isPublicBetaPath("/beta/login")).toBe(true);
    expect(isPublicBetaPath("/beta/login/")).toBe(true);
    expect(isPublicBetaPath("/beta/reset-password")).toBe(true);
    expect(isPublicBetaPath("/beta")).toBe(false);
    expect(isPublicBetaPath("/beta/login-help")).toBe(false);
  });
});

describe("Google sign-in's page and messages", () => {
  it("lets signed-out people reach the page Google returns to, which is never a place to land after", () => {
    expect(GOOGLE_CALLBACK).toBe("/beta/auth/google");
    expect(isPublicBetaPath(GOOGLE_CALLBACK)).toBe(true);
    expect(safeNextPath(GOOGLE_CALLBACK)).toBe("/beta");
  });

  it("says why a Google sign-in came back, and shows nothing for anything else", () => {
    expect(googleErrorMessage("google")).toMatch(/didn't finish/);
    expect(googleErrorMessage("google-cancelled")).toMatch(/left Google before finishing/);
    expect(googleErrorMessage("google-expired")).toMatch(/took too long/);
    expect(googleErrorMessage("google-wait")).toMatch(/Too many attempts/);
    expect(googleErrorMessage("google-unlinked")).toMatch(/email and password instead/);
    expect(googleErrorMessage("google-no-account")).toMatch(/invite-only/);
    for (const other of [undefined, null, "", "toString", "__proto__", "<script>"]) expect(googleErrorMessage(other)).toBeUndefined();
  });

  it("goes back to sign-in with the place the person was headed, on this site only", () => {
    const approve = "/beta/authorize?client_id=claude&state=s";
    const path = googleFailedPath("google", approve);
    expect(path.startsWith("/beta/login?error=google&next=")).toBe(true);
    expect(new URL(path, "https://x.test").searchParams.get("next")).toBe(approve);
    for (const next of [undefined, "", "/beta", "https://evil.example/", "//evil.example", "/beta/login"]) {
      expect(googleFailedPath("google", next)).toBe("/beta/login?error=google");
    }
  });
});

describe("passwordProblem", () => {
  it("matches the policy in insforge.toml", () => {
    expect(passwordProblem("short1")).toMatch(/at least 12/);
    expect(passwordProblem("no-numbers-here")).toMatch(/number/);
    expect(passwordProblem("long-enough-1")).toBeNull();
  });
});

describe("error messages", () => {
  it("never reveals whether an email has an account", () => {
    const unknownEmail = signInErrorMessage({ statusCode: 404, error: "USER_NOT_FOUND" });
    const wrongPassword = signInErrorMessage({ statusCode: 401, error: "AUTH_INVALID_CREDENTIALS" });
    expect(unknownEmail).toBe(wrongPassword);
  });

  it("says so when the password is right but the email is unconfirmed, instead of 'do not match'", () => {
    // What InsForge returns when require_email_verification is on (seen on prod 2026-10-21).
    const unverified = { statusCode: 403, error: "FORBIDDEN", message: "Email verification required" };
    expect(needsEmailVerification(unverified)).toBe(true);
    expect(signInErrorMessage(unverified)).toMatch(/Confirm your email/);
    expect(signInErrorMessage(unverified)).not.toMatch(/do not match/);
    expect(needsEmailVerification({ statusCode: 401, error: "AUTH_INVALID_CREDENTIALS" })).toBe(false);
    expect(needsEmailVerification({ statusCode: 403, message: "Forbidden" })).toBe(false);
    expect(verifyErrorMessage({ statusCode: 400 })).toMatch(/not valid or has expired/);
  });

  it("explains rate limits and outages", () => {
    expect(signInErrorMessage({ statusCode: 429 })).toMatch(/Too many attempts/);
    expect(signInErrorMessage({ statusCode: 503 })).toMatch(/not responding/);
    expect(resetErrorMessage({ statusCode: 400 })).toMatch(/not valid or has expired/);
    expect(signInErrorMessage(null)).toBeNull();
  });
});

describe("open sign-up", () => {
  it("is off unless switched on", () => {
    expect(signupOpen({})).toBe(false);
    expect(signupOpen({ PUBLIC_SIGNUP: "true" })).toBe(false);
    expect(signupOpen({ PUBLIC_SIGNUP: "on" })).toBe(true);
  });
  it("lets signed-out visitors reach the sign-up page and Google's return address", () => {
    expect(isPublicBetaPath("/beta/signup")).toBe(true);
    expect(isPublicBetaPath("/beta/auth/callback")).toBe(true);
  });
  it("never says whether an email already has an account", () => {
    expect(signUpErrorMessage({ statusCode: 409 })).toBe(signUpErrorMessage({ statusCode: 400 }));
    expect(signUpErrorMessage({ statusCode: 422 })).toBe(signUpErrorMessage({ statusCode: 400 }));
    expect(signUpErrorMessage({ statusCode: 400 })).toMatch(/with that email/);
    expect(signUpErrorMessage({ statusCode: 429 })).toMatch(/Too many attempts/);
    expect(signUpErrorMessage({ statusCode: 403 })).toMatch(/Sign-up is closed/);
  });
  it("calls a rejected site key or an outage a problem on our side, not the email's", () => {
    for (const statusCode of [401, 404, 500, 502, 503, undefined]) {
      expect(signUpErrorMessage({ statusCode })).toBe(SIGNUP_SERVICE_PROBLEM);
    }
    expect(SIGNUP_SERVICE_PROBLEM).not.toMatch(/that email/);
    expect(SIGNUP_SERVICE_PROBLEM).toMatch(/Try again/);
    expect(signUpErrorMessage(null)).toBeNull();
  });
  it("logs only the status and error code of a failed sign-up", () => {
    expect(signUpFailureLog({ statusCode: 401, error: "AUTH_INVALID_CREDENTIALS", message: "Invalid token" })).toBe(
      "signup failed: status=401 code=AUTH_INVALID_CREDENTIALS",
    );
    const line = signUpFailureLog({ statusCode: 409, error: "ada@example.com already exists", message: "User ada@example.com exists" });
    expect(line).toBe("signup failed: status=409 code=other");
    expect(line).not.toMatch(/ada|example/);
    expect(signUpFailureLog({})).toBe("signup failed: status=none code=other");
    expect(signUpFailureLog(undefined)).toBe("signup failed: status=none code=other");
  });
});

describe("long next values and paths (ReDoS)", () => {
  it("sends a next value over 2,048 characters to the home page without parsing it", () => {
    const started = performance.now();
    expect(safeNextPath(`/beta/${"/".repeat(1_000_000)}x`)).toBe("/beta");
    expect(safeNextPath(`/beta/posts?q=${"a".repeat(2100)}`)).toBe("/beta");
    expect(performance.now() - started).toBeLessThan(500);
    expect(safeNextPath(`/beta/posts?q=${"a".repeat(1000)}`)).toBe(`/beta/posts?q=${"a".repeat(1000)}`);
  });

  it("checks long paths in linear time", () => {
    const started = performance.now();
    expect(isPublicBetaPath(`/beta/${"/".repeat(1_000_000)}x`)).toBe(false);
    expect(isSignedOutOnlyPath(`/beta/${"/".repeat(1_000_000)}x`)).toBe(false);
    expect(performance.now() - started).toBeLessThan(500);
    expect(isPublicBetaPath("/beta/login//")).toBe(true);
    expect(isSignedOutOnlyPath("/beta/signup/")).toBe(true);
  });
});
