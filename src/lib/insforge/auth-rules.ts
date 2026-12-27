// Pure rules for the InsForge sign-in flow, shared by the proxy, server actions and the
// account script. No framework imports, so they are easy to test.
import { trimTrailingSlashes } from "../../../backend/lib/text";

export const BETA_HOME = "/beta";
export const BETA_LOGIN = "/beta/login";
export const BETA_SIGNUP = "/beta/signup";
// Where Google sends people back after they sign in (must be in insforge.toml's
// allowed_redirect_urls for every site address).
export const OAUTH_CALLBACK = "/beta/auth/callback";
export const OAUTH_VERIFIER_COOKIE = "ps_oauth_verifier";
// Where Google sends people back with our own sign-in (backend/lib/auth GOOGLE_SIGN_IN_PATH;
// a redirect URI on the Google client), and the cookie that ties the trips to this browser.
export const GOOGLE_CALLBACK = "/beta/auth/google";
export const GOOGLE_TRIPS_COOKIE = "ps_google_trips";

// Pages under /beta that signed-out visitors may open.
// "/beta/auth/ended" clears the cookie of a session that is over (src/lib/sign-in/rules.ts).
export const PUBLIC_BETA_PATHS = [BETA_LOGIN, BETA_SIGNUP, OAUTH_CALLBACK, GOOGLE_CALLBACK, "/beta/reset-password", "/beta/auth/ended"] as const;

// Sign-in and sign-up pages are for signed-out visitors only; signed-in people go to the app.
export const SIGNED_OUT_ONLY_PATHS = [BETA_LOGIN, BETA_SIGNUP] as const;

// Open sign-up is switched on per environment (PUBLIC_SIGNUP=on). Off, the site stays
// invite-only: no sign-up page, no Google button.
export function signupOpen(env: Record<string, string | undefined> = process.env) {
  return env.PUBLIC_SIGNUP === "on";
}

// "Continue with Google" is offered with our own sign-in only (src/lib/sign-in/rules.ts,
// googleSignInOn): on InsForge, Google's screen would name InsForge.

// Why a Google sign-in came back to the sign-in page (?error=), in plain words. The person
// has just proved the Google email is theirs, so saying what we found about it reveals
// nothing to anyone else.
export const GOOGLE_ERRORS = {
  google: "Signing in with Google didn't finish. Try again.",
  "google-cancelled": "You left Google before finishing. Try again, or use your email and password.",
  "google-expired": "That Google sign-in took too long or started in another browser. Try again.",
  "google-wait": "Too many attempts. Wait a few minutes, then try again.",
  "google-unlinked": "We couldn't sign you in with Google for that email. Sign in with your email and password instead.",
  "google-no-account": "No Post Social account uses that Google email. Post Social is invite-only for now.",
} as const;
export type GoogleError = keyof typeof GOOGLE_ERRORS;
export function isGoogleError(error: string | null | undefined): error is GoogleError {
  return Boolean(error) && Object.hasOwn(GOOGLE_ERRORS, error!);
}
export function googleErrorMessage(error: string | null | undefined): string | undefined {
  return isGoogleError(error) ? GOOGLE_ERRORS[error] : undefined;
}

// The sign-in page after a Google try that didn't work. It keeps where the person was headed
// (approving an AI agent's connection, say), so the next try still ends there.
export function googleFailedPath(error: GoogleError, next: string | null | undefined): string {
  const to = safeNextPath(next);
  return `${BETA_LOGIN}?${new URLSearchParams({ error, ...(to === BETA_HOME ? {} : { next: to }) })}`;
}

// Longest ?next= destination accepted; anything longer goes to the home page.
export const NEXT_MAX_LENGTH = 2048;

export function isPublicBetaPath(pathname: string) {
  return (PUBLIC_BETA_PATHS as readonly string[]).includes(trimTrailingSlashes(pathname) || "/");
}

export function isSignedOutOnlyPath(pathname: string) {
  return (SIGNED_OUT_ONLY_PATHS as readonly string[]).includes(trimTrailingSlashes(pathname));
}

// Only same-site paths inside the new app are allowed as post-sign-in destinations, so a
// crafted ?next= link cannot send someone to another site.
export function safeNextPath(next: string | null | undefined) {
  if (!next || next.length > NEXT_MAX_LENGTH || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return BETA_HOME;
  let url: URL;
  try {
    url = new URL(next, "https://postsocial.invalid");
  } catch {
    return BETA_HOME;
  }
  if (url.origin !== "https://postsocial.invalid") return BETA_HOME;
  const path = url.pathname;
  if (path !== BETA_HOME && !path.startsWith(`${BETA_HOME}/`)) return BETA_HOME;
  if (isPublicBetaPath(path)) return BETA_HOME;
  return `${path}${url.search}`;
}

// Mirrors [auth.password] in insforge.toml.
export const PASSWORD_MIN_LENGTH = 12;

export function passwordProblem(password: string) {
  if (password.length < PASSWORD_MIN_LENGTH) return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  if (!/[0-9]/.test(password)) return "Include at least one number.";
  return null;
}

type MaybeAuthError = { statusCode?: number; error?: string; message?: string } | null | undefined;

// Plain-language messages. Sign-in failures never reveal whether the email exists.
// The sign-in service turns away a right password while the email is unconfirmed (only
// when email verification is switched on). It checks the password first, so saying so
// does not reveal whether an email has an account.
export function needsEmailVerification(error: MaybeAuthError) {
  return Boolean(error && error.statusCode === 403 && /verif/i.test(`${error.error ?? ""} ${error.message ?? ""}`));
}

export function signInErrorMessage(error: MaybeAuthError) {
  if (!error) return null;
  if (error.statusCode === 429) return "Too many attempts. Wait a minute, then try again.";
  if (needsEmailVerification(error)) return "Confirm your email first. We sent you a code.";
  if (error.statusCode !== undefined && error.statusCode >= 500) {
    return "The sign-in service is not responding. Try again in a moment.";
  }
  return "That email and password do not match. Check them and try again.";
}

// Sign-up answers caused by what the person typed (a bad or taken email, a weak password).
// Anything else the service turns away, such as a 401 when it rejects the site's own key, a
// missing endpoint or a 5xx, is our problem, so the form says so instead of blaming the email.
const SIGNUP_PERSON_STATUSES = new Set([400, 409, 422]);

export const SIGNUP_SERVICE_PROBLEM =
  "Something went wrong on our side, so we couldn't create your account. Try again in a few minutes. If it keeps happening, email support@postsocial.xyz.";

export function signUpErrorMessage(error: MaybeAuthError) {
  if (!error) return null;
  if (error.statusCode === 429) return "Too many attempts. Wait a minute, then try again.";
  if (error.statusCode === 403) return "Sign-up is closed right now. Contact support@postsocial.xyz.";
  // Taken addresses get the same answer as other problems with the email, so the form cannot
  // be used to find out who has an account.
  if (error.statusCode !== undefined && SIGNUP_PERSON_STATUSES.has(error.statusCode)) {
    return "We couldn't create an account with that email. If you already have one, sign in instead.";
  }
  return SIGNUP_SERVICE_PROBLEM;
}

// The server log line for a failed sign-up: the status and the service's error code only.
// Never the email, the name or the service's message, which can repeat the email.
export function signUpFailureLog(error: MaybeAuthError) {
  const status = typeof error?.statusCode === "number" && Number.isInteger(error.statusCode) ? error.statusCode : "none";
  const code = typeof error?.error === "string" && /^[A-Z0-9_]{1,64}$/.test(error.error) ? error.error : "other";
  return `signup failed: status=${status} code=${code}`;
}

export function verifyErrorMessage(error: MaybeAuthError) {
  if (!error) return null;
  if (error.statusCode === 429) return "Too many attempts. Wait a minute, then try again.";
  if (error.statusCode !== undefined && error.statusCode >= 500) {
    return "The sign-in service is not responding. Try again in a moment.";
  }
  return "That code is not valid or has expired. Sign in again to get a new one.";
}

export function resetErrorMessage(error: MaybeAuthError) {
  if (!error) return null;
  if (error.statusCode === 429) return "Too many attempts. Wait a minute, then try again.";
  if (error.statusCode !== undefined && error.statusCode >= 500) {
    return "The sign-in service is not responding. Try again in a moment.";
  }
  return "That code is not valid or has expired. Request a new one and try again.";
}
