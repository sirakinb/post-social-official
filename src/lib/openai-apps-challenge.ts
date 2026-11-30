// OpenAI's plugin portal checks we own this domain before it reviews the Post Social plugin:
// it gives a token, and /.well-known/openai-apps-challenge must return exactly that token as
// plain text. The token isn't a secret (anyone can read the page); it lives in the
// OPENAI_APPS_CHALLENGE setting on Vercel so it can be set without a code change. Not set: 404.
export function challengeResponse(token: string | undefined) {
  const value = token?.trim();
  if (!value) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return new Response(value, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
