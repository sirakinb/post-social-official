// Where the website's sign-in lives, and how it remembers a signed-in browser. No framework
// imports, so the proxy, the server actions and tests can all use it.
//
// Sign-in is our own API's (backend/lib/auth). SIGN_IN_URL (per environment, in Vercel) is its
// address, e.g. https://api.postsocial.xyz/auth. The same environment must point API_BASE_URL,
// CONNECTIONS_BASE_URL and FUNCTIONS_BASE_URL at that API too, because the session it hands
// out is only good there.
import { trimTrailingSlashes } from "../../../backend/lib/text";

type Env = Record<string, string | undefined>;

// The API's sign-in address, or null when it isn't set: then nobody can sign in.
export function ownSignInUrl(env: Env = process.env): string | null {
  const url = trimTrailingSlashes((env.SIGN_IN_URL ?? "").trim());
  return /^https?:\/\/[^\s/]+\/\S*$/.test(url) ? url : null;
}

// "Continue with Google" uses Post Social's verified Google app. GOOGLE_SIGN_IN=off (web settings) hides it without a code change.
export function googleSignInOn(env: Env = process.env): boolean {
  return ownSignInUrl(env) !== null && (env.GOOGLE_SIGN_IN ?? "").trim().toLowerCase() !== "off";
}

// One trip to Google: its state, and where to go after.
export type GoogleTrip = { state: string; next: string };

// The cookie holds the last few trips this browser started, newest first, so pressing the
// button twice (or in two tabs) doesn't spoil the trip the person actually finishes.
const GOOGLE_TRIPS_KEPT = 3;
// Browsers drop a cookie over 4096 bytes, so older trips give way before that.
const GOOGLE_TRIPS_MAX_LENGTH = 3500;
// Longer than the ten minutes the API keeps a trip: someone who comes back too late can't
// finish it, but is still sent on to where they were headed once they try again.
export const GOOGLE_TRIPS_SECONDS = 30 * 60;

export function readGoogleTrips(raw: string | null | undefined): GoogleTrip[] {
  if (!raw) return [];
  try {
    const trips: unknown = JSON.parse(raw);
    if (!Array.isArray(trips)) return [];
    return trips
      .filter((trip): trip is GoogleTrip => typeof trip?.state === "string" && trip.state !== "" && typeof trip.next === "string")
      .map(({ state, next }) => ({ state, next }));
  } catch {
    return [];
  }
}

export function addGoogleTrip(raw: string | null | undefined, trip: GoogleTrip): string {
  const trips = [trip, ...readGoogleTrips(raw)].slice(0, GOOGLE_TRIPS_KEPT);
  while (trips.length > 1 && encodeURIComponent(JSON.stringify(trips)).length > GOOGLE_TRIPS_MAX_LENGTH) trips.pop();
  return JSON.stringify(trips);
}

// The server log line for a Google sign-in that didn't work: a short reason code only, never
// Google's code, the state, or anything about the person.
export function googleFailureLog(reason: string): string {
  return `google sign-in failed: reason=${/^[A-Za-z0-9_-]{1,64}$/.test(reason) ? reason : "other"}`;
}

// What a refused Google round trip (Better Auth's error code) shows on the sign-in page.
export function googleFailureReason(code: string | null | undefined): "google" | "google-unlinked" | "google-no-account" {
  if (code === "account_not_linked") return "google-unlinked";
  if (code === "signup_disabled") return "google-no-account";
  return "google";
}

// Where the `posts` and `media` handlers answer on our API (FUNCTIONS_BASE_URL).
export function functionsBaseUrl(env: Env = process.env): string {
  return trimTrailingSlashes((env.FUNCTIONS_BASE_URL ?? "").trim());
}

// The browser holds one cookie: the session token, which page scripts
// can't read. It lasts as long as the session does on the API (backend/lib/auth/auth.ts),
// and both are pushed out again while the person keeps using the app.
export const SESSION_COOKIE = "ps_session";
export const SESSION_SECONDS = 30 * 24 * 60 * 60;

export function sessionCookieOptions(env: Env = process.env) {
  return { httpOnly: true, secure: env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: SESSION_SECONDS };
}

// Where a page sends someone whose cookie no longer matches a session, so the cookie can
// be cleared (a page can't clear it itself) before they reach the sign-in page.
export const SESSION_ENDED = "/beta/auth/ended";
