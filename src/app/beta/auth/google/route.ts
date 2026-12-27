// Google sends people back here after "Continue with Google" (with our own sign-in). It
// finishes only a trip this browser started (the states in GOOGLE_TRIPS_COOKIE), has the API
// swap Google's one-time code for a session, keeps that session in the usual cookie, then
// opens the app, which creates a workspace for first-time visitors. A try that doesn't work
// goes back to the sign-in page, which still knows where the person was headed.
import { NextResponse, type NextRequest } from "next/server";
import { BETA_HOME, GOOGLE_TRIPS_COOKIE, googleFailedPath, safeNextPath, type GoogleError } from "@/lib/insforge/auth-rules";
import { finishGoogle } from "@/lib/sign-in/ours";
import { googleFailureLog, googleFailureReason, googleSignInOn, readGoogleTrips, SESSION_COOKIE, sessionCookieOptions } from "@/lib/sign-in/rules";

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  const refused = url.searchParams.get("error");
  const trips = readGoogleTrips(request.cookies.get(GOOGLE_TRIPS_COOKIE)?.value);
  const trip = trips.find((started) => started.state === state);

  // The cookie stays: someone who cancelled can press Back and finish the same trip.
  const backToSignIn = (error: GoogleError, reason: string) => {
    console.warn(googleFailureLog(reason));
    return NextResponse.redirect(new URL(googleFailedPath(error, (trip ?? trips[0])?.next), request.url));
  };

  if (!googleSignInOn()) return backToSignIn("google", "switched_off");
  if (refused === "access_denied") return backToSignIn("google-cancelled", "cancelled");
  if (refused !== null) return backToSignIn("google", refused);
  if (!trip) return backToSignIn("google-expired", trips.length ? "other_trip" : "no_trip");
  if (!code) return backToSignIn("google", "no_code");

  const finished = await finishGoogle(code, trip.state);
  if ("failure" in finished) return backToSignIn(googleFailureReason(finished.failure), finished.failure);

  const done = NextResponse.redirect(new URL(safeNextPath(trip.next), request.url));
  done.cookies.delete({ name: GOOGLE_TRIPS_COOKIE, path: BETA_HOME });
  done.cookies.set(SESSION_COOKIE, finished.token, sessionCookieOptions());
  return done;
}
