import { challengeResponse } from "@/lib/openai-apps-challenge";

// Read on every request, so the token set on Vercel is never baked into a build.
export const dynamic = "force-dynamic";

export function GET() {
  return challengeResponse(process.env.OPENAI_APPS_CHALLENGE);
}
