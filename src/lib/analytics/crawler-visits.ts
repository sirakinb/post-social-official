import type { NextFetchEvent, NextRequest } from "next/server";
import { resolveAppEnv } from "@/components/environment-badge";

// Reports visits by AI crawlers to New SEO, our search and AI-answers tracker: which crawler,
// which page, and the status it got. Only the live site reports, only once NEW_SEO_KEY is set,
// and nothing is sent about any other visitor.
//
// The proxy runs before the page does, so it can't see the page's status. Once the crawler is
// being answered, the same address is asked for again in the background (HEAD, no body) and
// that status is reported. STATUS_CHECK marks the second request, so it is never counted itself.
const ENDPOINT = "https://new-seo.aki-b.workers.dev/api/crawlers";
const STATUS_CHECK = "x-ps-status-check";
const TIMEOUT_MS = 10_000;

const AI_CRAWLERS = /GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Claude-SearchBot|Claude-User|PerplexityBot|Perplexity-User|Applebot|Amazonbot|Bytespider|CCBot|DuckAssistBot|GoogleOther|Meta-ExternalAgent|MistralAI-User/i;

// Not pages: addresses forwarded to the API, PostHog or a platform, tracked links (asking again
// would count a click), media files and sign-in steps.
const NOT_PAGES = /^\/(api|ingest|l|mcp|meta|oauth|stripe|tiktok-media|beta\/auth|\.well-known\/oauth-[^/]*)(\/|$)/;

export function isStatusCheck(request: NextRequest) {
  return request.headers.has(STATUS_CHECK);
}

/** Never awaited by the page, and never throws. */
export function reportCrawlerVisit(request: NextRequest, event?: NextFetchEvent) {
  const key = process.env.NEW_SEO_KEY;
  const userAgent = request.headers.get("user-agent") ?? "";
  if (!key || !event || resolveAppEnv() !== "production") return;
  if (!AI_CRAWLERS.test(userAgent) || !["GET", "HEAD"].includes(request.method)) return;
  if (NOT_PAGES.test(request.nextUrl.pathname)) return;
  event.waitUntil(send(request, userAgent, key).catch(() => {}));
}

async function send(request: NextRequest, userAgent: string, key: string) {
  const { status } = await fetch(request.url, {
    method: "HEAD",
    headers: { "User-Agent": userAgent, Accept: request.headers.get("accept") ?? "*/*", [STATUS_CHECK]: "1" },
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  await fetch(ENDPOINT, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    // The path only: a query string can carry a token.
    body: JSON.stringify({ userAgent, path: request.nextUrl.pathname, status }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}
