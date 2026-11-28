// Google sends people back here after "Continue with Google" (with our own sign-in). It
// finishes only a trip this browser started (the state in GOOGLE_STATE_COOKIE), has the API
// swap Google's one-time code for a session, keeps that session in the usual cookie, then
// opens the app, which creates a workspace for first-time visitors.
import { NextResponse, type NextRequest } from "next/server";
import { BETA_LOGIN, GOOGLE_CALLBACK, GOOGLE_STATE_COOKIE, safeNextPath } from "@/lib/insforge/auth-rules";
import { finishGoogle } from "@/lib/sign-in/ours";
import { googleFailureReason, googleSignInOn, readGoogleTrip, SESSION_COOKIE, sessionCookieOptions } from "@/lib/sign-in/rules";

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const trip = readGoogleTrip(request.cookies.get(GOOGLE_STATE_COOKIE)?.value);
  const leave = (response: NextResponse) => {
    response.cookies.delete({ name: GOOGLE_STATE_COOKIE, path: GOOGLE_CALLBACK });
    return response;
  };
  const backToSignIn = (reason: string) => leave(NextResponse.redirect(new URL(`${BETA_LOGIN}?error=${reason}`, request.url)));

  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  // Not started here, or the person cancelled on Google's page.
  if (!googleSignInOn() || !trip || !state || state !== trip.state || !code || url.searchParams.has("error")) return backToSignIn("google");

  const finished = await finishGoogle(code, state);
  if ("failure" in finished) return backToSignIn(googleFailureReason(finished.failure));

  const done = leave(NextResponse.redirect(new URL(safeNextPath(trip.next), request.url)));
  done.cookies.set(SESSION_COOKIE, finished.token, sessionCookieOptions());
  return done;
}
