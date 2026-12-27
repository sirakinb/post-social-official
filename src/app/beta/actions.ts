"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createServerClient } from "@insforge/sdk/ssr";
import { insforgeAuthActions } from "@/lib/insforge/server";
import {
  BETA_HOME,
  BETA_LOGIN,
  GOOGLE_TRIPS_COOKIE,
  googleFailedPath,
  needsEmailVerification,
  OAUTH_CALLBACK,
  OAUTH_VERIFIER_COOKIE,
  passwordProblem,
  resetErrorMessage,
  safeNextPath,
  signInErrorMessage,
  signUpErrorMessage,
  signUpFailureLog,
  signupOpen,
  verifyErrorMessage,
} from "@/lib/insforge/auth-rules";
import { checkAuthLimit, recordAuthFailure } from "@/lib/security/limits";
import * as own from "@/lib/sign-in/ours";
import { addGoogleTrip, GOOGLE_TRIPS_SECONDS, googleFailureLog, googleSignInOn, ownSignInUrl } from "@/lib/sign-in/rules";

// Each action below does the same thing with whichever sign-in this environment uses:
// InsForge's, or our own API's when SIGN_IN_URL is set (src/lib/sign-in/rules.ts). The
// limits, the messages and the screens are the same either way.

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

  const { signedIn, error } = ownSignInUrl() ? await own.signInWithPassword(email, password) : await insforgeSignIn(email, password);
  if (needsEmailVerification(error)) return sendVerificationCode(email);
  if (error || !signedIn) {
    if (wrongAnswer(error)) await recordAuthFailure("signin", email);
    return { error: signInErrorMessage(error ?? { statusCode: 401 }) ?? undefined };
  }

  redirect(safeNextPath(field(formData, "next")));
}

async function insforgeSignIn(email: string, password: string) {
  const auth = await insforgeAuthActions();
  const { data, error } = await auth.signInWithPassword({ email, password });
  return { signedIn: Boolean(data?.user), error };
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
    const { error } = ownSignInUrl() ? await own.sendVerificationCode(email) : await createServerClient().auth.resendVerificationEmail({ email });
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

  const { signedIn, error } = ownSignInUrl() ? await own.verifyEmail(email, code) : await insforgeVerifyEmail(email, code);
  if (error?.statusCode === 400 || (!error && !signedIn)) {
    await recordAuthFailure("reset_complete", email);
    return { step: "verify", email, codeRejected: true };
  }
  if (error || !signedIn) return { step: "verify", email, error: verifyErrorMessage(error) ?? undefined };

  redirect(safeNextPath(field(formData, "next")));
}

async function insforgeVerifyEmail(email: string, code: string) {
  const auth = await insforgeAuthActions();
  const { data, error } = await auth.verifyEmail({ email, otp: code });
  return { signedIn: Boolean(data?.user), error };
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

  // Our own sign-in always asks for the emailed code before anyone is signed in.
  const { data, error } = ownSignInUrl() ? { data: null, error: (await own.signUp(email, password, name)).error } : await (await insforgeAuthActions()).signUp({ email, password, name });
  if (error) {
    // Status and error code only, so a rejected site key or an outage shows up in the logs
    // without recording who tried to sign up.
    console.warn(signUpFailureLog(error));
    return { error: signUpErrorMessage(error) ?? undefined };
  }
  if (!data?.user || (data as { requireEmailVerification?: boolean }).requireEmailVerification) {
    return { step: "verify", email, notice: `We sent a code to ${email}. Enter it to finish creating your account.`, sentAt: Date.now() };
  }
  redirect(safeNextPath(field(formData, "next")));
}

// Google sign-in (and sign-up for a new email, while sign-up is open).
//
// With our own sign-in: the API makes the Google address (with a PKCE challenge it keeps
// itself), and the trip's state waits in a short-lived httpOnly cookie on this browser, so
// the page Google returns to (GOOGLE_CALLBACK) only finishes a trip this browser started.
// Trips add up in that cookie: a second press doesn't undo the first.
//
// On InsForge (button hidden): the PKCE verifier waits in a cookie for OAUTH_CALLBACK.
export async function startGoogleSignIn(formData: FormData) {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const proto = requestHeaders.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  const next = safeNextPath(field(formData, "next"));

  if (ownSignInUrl()) {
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

  // Google sign-in through InsForge (its button is hidden).
  if (!signupOpen()) redirect(BETA_LOGIN);
  const callback = new URL(OAUTH_CALLBACK, `${proto}://${host}`);
  if (next !== "/beta") callback.searchParams.set("next", next);

  const auth = await insforgeAuthActions();
  const { data, error } = await auth.signInWithOAuth("google", { redirectTo: callback.toString(), skipBrowserRedirect: true });
  if (error || !data?.url || !data.codeVerifier) redirect(`${BETA_LOGIN}?error=google`);
  (await cookies()).set(OAUTH_VERIFIER_COOKIE, data.codeVerifier, {
    httpOnly: true,
    secure: proto === "https",
    sameSite: "lax",
    path: OAUTH_CALLBACK,
    maxAge: 600,
  });
  redirect(data.url);
}

export async function signOut() {
  if (ownSignInUrl()) await own.signOut();
  else await (await insforgeAuthActions()).signOut();
  redirect(BETA_LOGIN);
}

// Password reset uses a one-time code sent by email (reset_password_method = "code").
export async function requestPasswordReset(_previous: FormState, formData: FormData): Promise<FormState> {
  const email = field(formData, "email");
  if (!email) return { step: "request", error: "Enter the email you sign in with." };
  const limit = await checkAuthLimit("reset_request", email);
  if (limit.blocked) return { step: "request", email, error: limit.blocked };
  const sent = "If that email has an account, we sent it a reset code. It expires soon, so use it now.";
  // Too many reset emails for this address already: answer the same, send nothing more.
  if (!limit.send) return { step: "complete", email, notice: sent };

  const { error } = ownSignInUrl() ? await own.sendResetCode(email) : await createServerClient().auth.sendResetPasswordEmail({ email });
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

  if (ownSignInUrl()) {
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

  const client = createServerClient();
  const exchange = await client.auth.exchangeResetPasswordToken({ email, code });
  if (exchange.error || !exchange.data?.token) {
    if (wrongAnswer(exchange.error)) await recordAuthFailure("reset_complete", email);
    return { step: "complete", email, error: resetErrorMessage(exchange.error ?? { statusCode: 400 }) ?? undefined };
  }
  const reset = await client.auth.resetPassword({ newPassword, otp: exchange.data.token });
  if (reset.error) {
    return { step: "complete", email, error: resetErrorMessage(reset.error) ?? undefined };
  }
  // End any session in this browser so the person lands on the sign-in page and sees the
  // confirmation, instead of being bounced into the app by the proxy.
  const auth = await insforgeAuthActions();
  await auth.signOut();
  redirect(`${BETA_LOGIN}?reset=done`);
}
