import { googleErrorMessage, isGoogleError, signupOpen } from "@/lib/insforge/auth-rules";
import { googleSignInOn } from "@/lib/sign-in/rules";
import { AuthCard } from "../auth-card";
import { GoogleButton, GoogleFailureNote, OrDivider, SignInForm } from "../forms";

export const metadata = { title: "Sign in · Post Social" };

export default async function BetaLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reset?: string; error?: string }>;
}) {
  const { next, reset, error } = await searchParams;
  const open = signupOpen();
  // Offered even while invite-only: people who already have an account can use it.
  const google = googleSignInOn();
  return (
    <AuthCard
      title="Sign in to Post Social"
      intro={google ? "Welcome back. Sign in with Google or your email and password." : open ? "Welcome back. Sign in with your email and password." : "Post Social is invite-only for now. Use the email and password from your invitation."}
    >
      {isGoogleError(error) && <GoogleFailureNote reason={error} />}
      {google && (
        <>
          <GoogleButton next={next} />
          <OrDivider />
        </>
      )}
      <SignInForm
        next={next}
        signupLink={open}
        error={googleErrorMessage(error)}
        notice={reset === "done" ? "Your password was changed. Sign in with the new one." : undefined}
      />
    </AuthCard>
  );
}
