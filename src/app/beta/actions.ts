"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  BETA_HOME,
  BETA_LOGIN,
  GOOGLE_TRIPS_COOKIE,
  googleFailedPath,
  needsEmailVerification,
  passwordProblem,
  resetErrorMessage,
  safeNextPath,
  signInErrorMessage,
  signUpErrorMessage,
  signUpFailureLog,
  signupOpen,
  verifyErrorMessage,
} from "@/lib/sign-in/auth-rules";
import { checkAuthLimit, recordAuthFailure } from "@/lib/security/limits";
import * as own from "@/lib/sign-in/ours";
import { addGoogleTrip, GOOGLE_TRIPS_SECONDS, googleFailureLog, googleSignInOn } from "@/lib/sign-in/rules";

// Every action here asks our own API's sign-in (src/lib/sign-in/ours.ts).

// codeRejected: the email code didn't work. The backend says the same for a typo and an expired
// code, so the form words it by how long ago the code was sent.
// at: when the answer was given, so a form with two buttons shows the newest one.
export type FormState = { error?: string; notice?: string; step?: "request" | "complete" | "verify"; email?: string; codeRejected?: boolean; sentAt?: number; at?: number };

function field(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function signIn(_previous: FormState, formData: FormData): Promise<FormState> {
  const email = field(formData, "email");
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };
  const limit = await checkAuthLimit("signin", email);
  if (limit.blocked) return { error: limit.blocked };

  const { signedIn, error } = await own.signInWithPassword(email, password);
  if (needsEmailVerification(error)) return sendVerificationCode(email);
  if (error || !signedIn) {
    if (wrongAnswer(error)) await recordAuthFailure("signin", email);
    return { error: signInErrorMessage(error ?? { statusCode: 401 }) ?? undefined };
  }

  redirect(safeNextPath(field(formData, "next")));
}

// A wrong password or code (not the service being busy or down).
function wrongAnswer(error: { statusCode?: number } | null | undefined) {
  const status = error?.statusCode;
  return status === undefined || (status >= 400 && status < 500 && status !== 429);
}

// Right password, unconfirmed email: email a fresh code and ask for it. Sends share the
// password-reset email cap, so the form can't be used to fill someone's inbox.
async function sendVerificationCode(email: string): Promise<FormState> {
  const notice = `Confirm your email to finish signing in. We sent a code to ${email}.`;
  const limit = await checkAuthLimit("reset_request", email);
  if (limit.blocked) return { error: limit.blocked };
  if (limit.send) {
    const { error } = await own.sendVerificationCode(email);
    if (error && error.statusCode !== undefined && (error.statusCode === 429 || error.statusCode >= 500)) {
      return { error: verifyErrorMessage(error) ?? undefined };
    }
  }
  return { step: "verify", email, notice, sentAt: Date.now() };
}

// "Send a new code" on the code screen. Same cap as above, so it can't fill someone's inbox.
export async function resendEmailCode(_previous: FormState, formData: FormData): Promise<FormState> {
  const email = field(formData, "email");
  if (!email) return { step: "verify", error: "Start again from the sign-in page." };
  const sent = await sendVerificationCode(email);
  return sent.error ? { step: "verify", email, error: sent.error, at: Date.now() } : { step: "verify", email, notice: `We sent a new code to ${email}.`, sentAt: Date.now(), at: Date.now() };
}

// The code from the confirmation email. A correct code confirms the email and signs the
// person in.
export async function verifyEmailCode(previous: FormState, formData: FormData): Promise<FormState> {
  return { ...(await checkEmailCode(previous, formData)), at: Date.now() };
}

async function checkEmailCode(_previous: FormState, formData: FormData): Promise<FormState> {
  const email = field(formData, "email");
  const code = field(formData, "code");
  if (!email || !code) return { step: "verify", email, error: "Enter the code from the email." };
  if (!/^\d{6}$/.test(code)) return { step: "verify", email, error: "Enter the 6-digit code from the email." };
  const limit = await checkAuthLimit("reset_complete", email);
  if (limit.blocked) return { step: "verify", email, error: limit.blocked };

  const { signedIn, error } = await own.verifyEmail(email, code);
  if (error?.statusCode === 400 || (!error && !signedIn)) {
    await recordAuthFailure("reset_complete", email);
    return { step: "verify", email, codeRejected: true };
  }
  if (error || !signedIn) return { step: "verify", email, error: verifyErrorMessage(error) ?? undefined };

  redirect(safeNextPath(field(formData, "next")));
}

// Open sign-up with an email and password. The workspace is created on the first visit to
// the app (loadViewer), the same way as for Google sign-ups.
export async function signUp(_previous: FormState, formData: FormData): Promise<FormState> {
  if (!signupOpen()) return { error: "Post Social is invite-only for now." };
  const name = field(formData, "name").slice(0, 80);
  const email = field(formData, "email");
  const password = String(formData.get("password") ?? "");
  if (!name || !email || !password) return { error: "Enter your name, email and a password." };
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  const limit = await checkAuthLimit("signup", email);
  if (limit.blocked) return { error: limit.blocked };

  // Sign-up always asks for the emailed code before anyone is signed in.
  const { error } = await own.signUp(email, password, name);
  if (error) {
    // Status and error code only, so a rejected site key or an outage shows up in the logs
    // without recording who tried to sign up.
    console.warn(signUpFailureLog(error));
    return { error: signUpErrorMessage(error) ?? undefined };
  }
  return { step: "verify", email, notice: `We sent a code to ${email}. Enter it to finish creating your account.`, sentAt: Date.now() };
}

// Google sign-in (and sign-up for a new email, while sign-up is open).
//
// The API makes the Google address (with a PKCE challenge it keeps
// itself), and the trip's state waits in a short-lived httpOnly cookie on this browser, so
// the page Google returns to (GOOGLE_CALLBACK) only finishes a trip this browser started.
// Trips add up in that cookie: a second press doesn't undo the first.
export async function startGoogleSignIn(formData: FormData) {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const proto = requestHeaders.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  const next = safeNextPath(field(formData, "next"));

  if (!googleSignInOn() || !host) redirect(BETA_LOGIN);
  // Each start is remembered on the API for ten minutes, so starts are limited per
  // network like any other sign-in try (no email is known yet).
  const limit = await checkAuthLimit("signin", "");
  if (limit.blocked) {
    console.warn(googleFailureLog("too_many_attempts"));
    redirect(googleFailedPath("google-wait", next));
  }
  const started = await own.startGoogle(`${proto}://${host}`, signupOpen());
  if (!started) {
    console.warn(googleFailureLog("not_started"));
    redirect(googleFailedPath("google", next));
  }
  const jar = await cookies();
  jar.set(GOOGLE_TRIPS_COOKIE, addGoogleTrip(jar.get(GOOGLE_TRIPS_COOKIE)?.value, { state: started.state, next }), {
    httpOnly: true,
    secure: proto === "https",
    // Google's return is a top-level visit, which "lax" cookies go along with.
    sameSite: "lax",
    // Read back here on a second press, and on the page Google returns to.
    path: BETA_HOME,
    maxAge: GOOGLE_TRIPS_SECONDS,
  });
  redirect(started.url);
}

export async function signOut() {
  await own.signOut();
  redirect(BETA_LOGIN);
}

// Password reset uses a one-time code sent by email (backend/lib/auth).
export async function requestPasswordReset(_previous: FormState, formData: FormData): Promise<FormState> {
  const email = field(formData, "email");
  if (!email) return { step: "request", error: "Enter the email you sign in with." };
  const limit = await checkAuthLimit("reset_request", email);
  if (limit.blocked) return { step: "request", email, error: limit.blocked };
  const sent = "If that email has an account, we sent it a reset code. It expires soon, so use it now.";
  // Too many reset emails for this address already: answer the same, send nothing more.
  if (!limit.send) return { step: "complete", email, notice: sent };

  const { error } = await own.sendResetCode(email);
  // Same answer whether or not the account exists, so the form cannot be used to find accounts.
  if (error && error.statusCode !== undefined && (error.statusCode === 429 || error.statusCode >= 500)) {
    return { step: "request", email, error: resetErrorMessage(error) ?? undefined };
  }
  return {
    step: "complete",
    email,
    notice: sent,
  };
}

export async function completePasswordReset(_previous: FormState, formData: FormData): Promise<FormState> {
  const email = field(formData, "email");
  const code = field(formData, "code");
  const newPassword = String(formData.get("password") ?? "");
  const problem = passwordProblem(newPassword);
  if (!email || !code) return { step: "complete", email, error: "Enter the code from the email." };
  if (problem) return { step: "complete", email, error: problem };
  const limit = await checkAuthLimit("reset_complete", email);
  if (limit.blocked) return { step: "complete", email, error: limit.blocked };

  // One call checks the code and sets the password. It also ends every session the
  // person had, so only this browser's cookie is left to clear.
  const reset = await own.resetPassword(email, code, newPassword);
  if (reset.error) {
    if (reset.wrongCode) await recordAuthFailure("reset_complete", email);
    return { step: "complete", email, error: resetErrorMessage(reset.error) ?? undefined };
  }
  await own.signOut();
  redirect(`${BETA_LOGIN}?reset=done`);
}
