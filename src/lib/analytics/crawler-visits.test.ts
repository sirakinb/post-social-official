// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, type NextFetchEvent } from "next/server";
import { proxy } from "@/proxy";

const track = vi.hoisted(() => vi.fn());
vi.mock("@datafast/ai-crawl", () => ({ trackAICrawlerRequest: track }));

const ENDPOINT = "https://new-seo.aki-b.workers.dev/api/crawlers";
const CLAUDE = "Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)";
const fetchMock = vi.fn();

// Sends a request through the proxy, then waits for its background work.
async function visit(path: string, { userAgent = CLAUDE, method = "GET", headers = {} }: { userAgent?: string; method?: string; headers?: Record<string, string> } = {}) {
  const background: Promise<unknown>[] = [];
  const event = { waitUntil: (work: Promise<unknown>) => background.push(work) } as unknown as NextFetchEvent;
  const response = await proxy(new NextRequest(`https://www.postsocial.xyz${path}`, { method, headers: { "user-agent": userAgent, ...headers } }), event);
  await Promise.all(background);
  return response;
}

const reports = () => fetchMock.mock.calls.filter(([url]) => url === ENDPOINT).map(([, init]) => JSON.parse(init.body));

describe("AI crawler visits", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "production");
    vi.stubEnv("NEW_SEO_KEY", "test-key");
    vi.stubGlobal("fetch", fetchMock);
    track.mockReset();
    fetchMock.mockReset().mockImplementation(async (url: string) => new Response(null, { status: url === ENDPOINT ? 200 : 404 }));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("reports the crawler, the path without its query, and the status the page really gives", async () => {
    await visit("/old-page?token=abc");
    expect(reports()).toEqual([{ userAgent: CLAUDE, path: "/old-page", status: 404 }]);
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe("Bearer test-key");
  });

  it("says nothing about other visitors", async () => {
    await visit("/pricing", { userAgent: "Mozilla/5.0 (Macintosh) Chrome/140.0 Safari/537.36" });
    await visit("/pricing", { userAgent: "Googlebot/2.1" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("doesn't count its own status check, here or in DataFast", async () => {
    await visit("/pricing");
    const [url, init] = fetchMock.mock.calls[0];
    fetchMock.mockClear();
    track.mockClear();
    await visit(new URL(url).pathname, { method: init.method, headers: init.headers });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });

  it("leaves out addresses that aren't pages", async () => {
    for (const path of ["/api/v1/posts", "/mcp", "/l/abc", "/ingest/e", "/oauth/x/callback", "/beta/auth/google", "/.well-known/oauth-protected-resource"]) await visit(path);
    await visit("/pricing", { method: "POST" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is off without the key and on previews", async () => {
    vi.stubEnv("NEW_SEO_KEY", "");
    await visit("/pricing");
    vi.stubEnv("NEW_SEO_KEY", "test-key");
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "preview");
    await visit("/pricing");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never breaks the page when a request fails", async () => {
    fetchMock.mockRejectedValue(new Error("down"));
    expect((await visit("/pricing")).status).toBe(200);
  });
});
