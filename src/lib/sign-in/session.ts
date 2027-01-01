// The signed-in person's session token (see ./rules.ts). Server actions and route handlers send it to our backend as a bearer token.
import { cookies } from "next/headers";
import { BETA_LOGIN } from "@/lib/sign-in/auth-rules";
import { SESSION_COOKIE, SESSION_ENDED } from "./rules";

export async function sessionToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value || undefined;
}

// Where a page sends a visitor it found nobody signed in for, to come back to `next` after.
// A browser can still hold the cookie of a session that has ended;
// it goes by SESSION_ENDED first, which clears the cookie (a page can't), so the sign-in
// page doesn't take it for a signed-in person and send them straight back.
export async function signedOutPath(next: string): Promise<string> {
  const target = (await sessionToken()) ? SESSION_ENDED : BETA_LOGIN;
  return `${target}?next=${encodeURIComponent(next)}`;
}
