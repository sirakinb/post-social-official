import { ownSignInUrl } from "@/lib/sign-in/rules";

// Marks non-production deployments (Vercel Preview, local dev) so nobody mistakes
// dev data for the real thing. Renders nothing in production.
export function resolveAppEnv(
  appEnv = process.env.NEXT_PUBLIC_APP_ENV,
  vercelEnv = process.env.NEXT_PUBLIC_VERCEL_ENV,
  nodeEnv = process.env.NODE_ENV,
) {
  if (appEnv) return appEnv;
  // Vercel exposes its own environment name if NEXT_PUBLIC_APP_ENV is ever missing.
  if (vercelEnv) return vercelEnv;
  return nodeEnv === "production" ? "production" : "development";
}

// apiUrl: the API this deployment runs on (SIGN_IN_URL, see src/lib/sign-in/rules.ts).
export function EnvironmentBadge({
  appEnv = resolveAppEnv(),
  apiUrl = ownSignInUrl(),
}: {
  appEnv?: string;
  apiUrl?: string | null;
}) {
  if (appEnv === "production") return null;

  return (
    <div
      role="status"
      aria-label={`Environment: ${appEnv}`}
      className="fixed bottom-3 left-3 z-50 rounded-full bg-amber-400 px-3 py-1 font-mono text-xs font-semibold text-black shadow"
    >
      {appEnv} · {apiUrl ? `AWS ${new URL(apiUrl).host}` : "no backend set"}
    </div>
  );
}
