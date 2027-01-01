import type { NextConfig } from "next";

const developmentSources = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
const developmentConnections = process.env.NODE_ENV === "development" ? " ws://localhost:* ws://127.0.0.1:* http://localhost:* http://127.0.0.1:*" : "";

// Browsers upload media straight to our Cloudflare R2 account (signed part links).
const mediaStorage = "https://5e9cbd18080d4f973442560e2140a3e0.r2.cloudflarestorage.com";

// DataFast (visitor analytics) loads its script from, and sends page views to, this address.
const analytics = "https://datafa.st";

// Rewardful (affiliate tracking) loads its script from r.wdfl.co and reports referral clicks to
// api.getrewardful.com (read from rw.js itself; Rewardful's docs don't list domains).
const affiliateScript = "https://r.wdfl.co";
const affiliateApi = "https://api.getrewardful.com";

// Crisp (support chat) loads its script, styles, fonts and a chat connection from its own
// domains, and runs short-lived workers from blob: addresses (docs.crisp.chat, "Crisp Domain Names").
const supportChat = "https://*.crisp.chat";
const supportChatSockets = "wss://*.relay.crisp.chat wss://*.relay.rescue.crisp.chat";

const securityHeaders = [
  { key: "Content-Security-Policy", value: [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    `frame-src ${supportChat}`,
    "object-src 'none'",
    `script-src 'self' 'unsafe-inline' ${analytics} ${affiliateScript} ${supportChat}${developmentSources}`,
    `style-src 'self' 'unsafe-inline' ${supportChat}`,
    `font-src 'self' data: ${supportChat}`,
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: https:",
    `connect-src 'self' ${mediaStorage} ${analytics} ${affiliateApi} ${supportChat} ${supportChatSockets}${developmentConnections}`,
    // The app's own service worker (/sw.js) and Crisp's blob: workers.
    `worker-src 'self' blob: ${supportChat}`,
    "upgrade-insecure-requests",
  ].join("; ") },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  outputFileTracingRoot: process.cwd(),
  allowedDevOrigins: ["127.0.0.1", "*.instabox.tech"], // the dev preview is served from an instabox.tech address
  images: {
    unoptimized: true,
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  // The old Convex app lived at /app and /login; old bookmarks and emails land on the web app.
  async redirects() {
    return [
      { source: "/app", destination: "/beta", permanent: false },
      { source: "/app/:path*", destination: "/beta", permanent: false },
      { source: "/login", destination: "/beta/login", permanent: false },
    ];
  },
  // The REST API and MCP server run on AWS (backend/service.ts); this site gives them their
  // public addresses (/api/v1/..., /mcp).
  // PostHog (analytics, replays, error tracking) is reached through this site, so the strict
  // content policy above still holds and blockers don't drop error reports.
  skipTrailingSlashRedirect: true,
  async rewrites() {
    const posthog = [
      { source: "/ingest/static/:path*", destination: "https://us-assets.i.posthog.com/static/:path*" },
      { source: "/ingest/array/:path*", destination: "https://us-assets.i.posthog.com/array/:path*" },
      { source: "/ingest/:path*", destination: "https://us.i.posthog.com/:path*" },
    ];
    const api = process.env.API_BASE_URL;
    const connections = process.env.CONNECTIONS_BASE_URL;
    // Addresses the platforms call, on our own domain: sign-in callbacks, Bluesky's client
    // description and key, Meta's deletion, deauthorize and webhook calls, and Stripe's
    // webhook. They are forwarded to the backend, so moving the backend only changes the
    // destinations here; nothing changes in a platform's dashboard. YouTube and TikTok have
    // their own pages (src/app/oauth), which win over the callback rule.
    const platforms = connections
      ? [
          { source: "/oauth/:platform(instagram|facebook|threads|linkedin|bluesky|x)/callback", destination: `${connections}/oauth/:platform/callback` },
          { source: "/oauth/bluesky/client-metadata.json", destination: `${connections}/oauth/bluesky/client-metadata.json` },
          { source: "/oauth/bluesky/jwks.json", destination: `${connections}/oauth/bluesky/jwks.json` },
          { source: "/meta/data-deletion", destination: `${connections}/meta/data-deletion` },
          { source: "/meta/data-deletion/status", destination: `${connections}/meta/data-deletion/status` },
          { source: "/meta/deauthorize", destination: `${connections}/meta/deauthorize` },
          { source: "/meta/webhooks", destination: `${connections}/meta/webhooks` },
        ]
      : [];
    if (!api) return [...posthog, ...platforms];
    return [
      ...posthog,
      ...platforms,
      { source: "/stripe/webhook", destination: `${api}/stripe/webhook` },
      { source: "/api/v1/:path*", destination: `${api}/v1/:path*` },
      { source: "/mcp", destination: `${api}/mcp` },
      // Saved profile pictures of connected accounts.
      { source: "/api/avatars/:path*", destination: `${api}/avatars/:path*` },
      // Tracked links in automations' DMs (backend/functions/api: /l/{code}).
      { source: "/l/:code", destination: `${api}/l/:code` },
      // OAuth for AI apps (ChatGPT, the Claude app): discovery, registration and tokens.
      // The sign-in page itself is /oauth/authorize, a page on this site.
      { source: "/.well-known/oauth-protected-resource", destination: `${api}/.well-known/oauth-protected-resource` },
      { source: "/.well-known/oauth-protected-resource/:path*", destination: `${api}/.well-known/oauth-protected-resource/:path*` },
      { source: "/.well-known/oauth-authorization-server", destination: `${api}/.well-known/oauth-authorization-server` },
      { source: "/.well-known/oauth-authorization-server/:path*", destination: `${api}/.well-known/oauth-authorization-server` },
      { source: "/oauth/register", destination: `${api}/oauth/register` },
      { source: "/oauth/token", destination: `${api}/oauth/token` },
      { source: "/oauth/revoke", destination: `${api}/oauth/revoke` },
    ];
  },
};

export default nextConfig;
