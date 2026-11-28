// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { GOOGLE_CALLBACK as WEBSITE_GOOGLE_PAGE, PASSWORD_MIN_LENGTH as WEBSITE_MIN, passwordProblem as websiteProblem } from "../../../src/lib/insforge/auth-rules";
import { ALLOWED, createAuth, GOOGLE_SIGN_IN_PATH, googleSignIn, PASSWORD_MIN_LENGTH, passwordProblem, SESSION_SECONDS, sessionTokenFrom, socialStartProblem } from "./auth";
import { CODE_MINUTES, composeCodeEmail, resendCodeSender, SIGN_IN_FROM } from "./emails";

describe("our own sign-in", () => {
  it("holds passwords to the rule the website shows people", () => {
    expect(PASSWORD_MIN_LENGTH).toBe(WEBSITE_MIN);
    for (const password of ["short1", "long-but-no-digits", "a-good-password-1", "", "123456789012"]) expect(passwordProblem(password)).toBe(websiteProblem(password));
    expect(passwordProblem(undefined)).toBe("Use at least 12 characters.");
    expect(passwordProblem(123456789012)).toBe("Use at least 12 characters.");
  });

  it("keeps people signed in for 30 days", () => {
    expect(SESSION_SECONDS).toBe(30 * 24 * 60 * 60);
  });

  it("offers sign up, sign in, sign out, the session, codes to confirm and reset, and Google; nothing else", () => {
    expect([...ALLOWED].sort()).toEqual([
      "GET /callback/google",
      "GET /get-session",
      "POST /email-otp/request-password-reset",
      "POST /email-otp/reset-password",
      "POST /email-otp/send-verification-otp",
      "POST /email-otp/verify-email",
      "POST /sign-in/email",
      "POST /sign-in/social",
      "POST /sign-out",
      "POST /sign-up/email",
    ]);
  });

  it("won't start with a short secret", () => {
    expect(() => createAuth({ pool: {} as never, secret: "too-short", baseUrl: "https://api.postsocial.test", trustedOrigins: [], sendCode: async () => {}, onError: () => {} })).toThrow(/at least 32/);
  });
});

describe("Google sign-in", () => {
  const settings = (values: Record<string, string>) => (name: string) => values[name];

  it("is on only with the Google client and the website's address, and returns to the website", () => {
    const full = { GOOGLE_CLIENT_ID: "id.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "s", CONNECTIONS_PUBLIC_URL: "https://www.postsocial.xyz/" };
    expect(googleSignIn(settings(full))).toEqual({ clientId: "id.apps.googleusercontent.com", clientSecret: "s", redirectUri: `https://www.postsocial.xyz${GOOGLE_SIGN_IN_PATH}` });
    // The page on the website that finishes it.
    expect(GOOGLE_SIGN_IN_PATH).toBe(WEBSITE_GOOGLE_PAGE);
    for (const missing of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "CONNECTIONS_PUBLIC_URL"]) {
      expect(googleSignIn(settings({ ...full, [missing]: "" }))).toBeNull();
    }
    // An address with a path isn't a site address.
    expect(googleSignIn(settings({ ...full, CONNECTIONS_PUBLIC_URL: "https://www.postsocial.xyz/beta" }))).toBeNull();
  });

  it("starts only a plain Google sign-in", () => {
    expect(socialStartProblem({ provider: "google", callbackURL: "https://www.postsocial.xyz/beta", errorCallbackURL: "https://www.postsocial.xyz/beta/login", requestSignUp: true, disableRedirect: true })).toBeNull();
    expect(socialStartProblem({ provider: "github" })).toBe("not google");
    expect(socialStartProblem({ provider: "google", idToken: { token: "x" } })).toBe("unexpected field idToken");
    expect(socialStartProblem({ provider: "google", scopes: ["gmail"] })).toBe("unexpected field scopes");
    expect(socialStartProblem({ provider: "google", additionalData: {} })).toBe("unexpected field additionalData");
    expect(socialStartProblem(null)).toBe("not an object");
    expect(socialStartProblem([])).toBe("not an object");
  });

  it("finds the session token in Better Auth's cookie, and ignores one being cleared", () => {
    const answer = (...cookies: string[]) => {
      const headers = new Headers();
      for (const cookie of cookies) headers.append("Set-Cookie", cookie);
      return headers;
    };
    expect(sessionTokenFrom(answer("__Secure-better-auth.session_token=abc.sig%3D; Path=/; HttpOnly; Secure"))).toBe("abc.sig=");
    expect(sessionTokenFrom(answer("better-auth.state=x; Max-Age=0", "better-auth.session_token=tok.sig; Path=/"))).toBe("tok.sig");
    expect(sessionTokenFrom(answer("better-auth.session_token=; Max-Age=0"))).toBeNull();
    expect(sessionTokenFrom(answer("other=1"))).toBeNull();
  });
});

describe("the code emails", () => {
  it("say what the code is for, show it, and say how long it works", () => {
    const confirm = composeCodeEmail("confirm-email", "ada@example.com", "482913");
    expect(confirm).toMatchObject({ to: "ada@example.com", subject: "482913 is your Post Social code", kind: "confirm-email" });
    expect(confirm.text).toContain("482913");
    expect(confirm.text).toContain(`${CODE_MINUTES} minutes`);
    expect(confirm.html).toContain("482913");
    expect(confirm.html).toContain("Confirm your email");

    const reset = composeCodeEmail("reset-password", "ada@example.com", "000042");
    expect(reset.subject).toBe("000042 is your Post Social password reset code");
    expect(reset.text).toContain("Your password stays as it is.");
    // Nothing but digits is ever placed in the page as a code.
    expect(() => composeCodeEmail("confirm-email", "ada@example.com", "<b>1</b>")).toThrow();
  });

  it("go to the person only, from our own address, and never copy anyone", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 }));
    await resendCodeSender("re_test", fetchImpl as unknown as typeof fetch)(composeCodeEmail("confirm-email", "ada@example.com", "482913"));
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    const sent = JSON.parse(String(init.body));
    expect(url).toBe("https://api.resend.com/emails");
    expect(sent).toMatchObject({ from: SIGN_IN_FROM, to: ["ada@example.com"] });
    expect(sent.cc).toBeUndefined();
    expect(sent.bcc).toBeUndefined();
    // The code isn't put anywhere Resend indexes or shows in lists besides the message itself.
    expect(JSON.stringify(sent.tags)).not.toContain("482913");
  });

  it("report a refusal without the code or the address", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 422 }));
    const error = await resendCodeSender("re_test", fetchImpl as unknown as typeof fetch)(composeCodeEmail("reset-password", "ada@example.com", "482913")).catch((e: Error) => e);
    expect(String(error)).toContain("422");
    expect(String(error)).not.toMatch(/482913|ada@example\.com/);
  });
});
