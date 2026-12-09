// The media relay on Cloudflare (infra/cloudflare/media-relay): copies a stored file into a
// platform's upload session from next to the storage, so the bytes don't leave through AWS,
// which charges for every GB going out. Used when both settings are present; without them,
// or when a call fails, the worker sends the bytes itself as it always has.
import type { Settings } from "../../../backend/lib/connections/platforms";
import type { ImportResult, InspectResult } from "../../../infra/cloudflare/media-relay/src/import";
import type { CopyResult } from "../../../infra/cloudflare/media-relay/src/relay";

export type RelayCopy = (input: { sourceUrl: string; uploadUrl: string; size: number; offset: number; authorization: string }) => Promise<CopyResult>;

function optional(setting: Settings, name: string) {
  try {
    return setting(name).trim();
  } catch {
    return "";
  }
}

// One call copies for about a minute and a half; allow it that and some slack.
const CALL_TIMEOUT_MS = 3 * 60_000;

// The relay's address and a way to call it, or undefined when it isn't set up.
function caller(setting: Settings, http: typeof fetch) {
  const base = optional(setting, "MEDIA_RELAY_URL").replace(/\/+$/, "");
  const secret = optional(setting, "MEDIA_RELAY_SECRET");
  if (!/^https:\/\//.test(base) || !secret) return undefined;
  return async <T>(path: string, body: Record<string, unknown>) => {
    const response = await http(`${base}${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`The media relay answered ${response.status}.`);
    return (await response.json()) as T;
  };
}

export function mediaRelay(setting: Settings, http: typeof fetch = fetch): RelayCopy | undefined {
  const call = caller(setting, http);
  return call && ((input) => call<CopyResult>("/copy", { source_url: input.sourceUrl, upload_url: input.uploadUrl, size: input.size, offset: input.offset, authorization: input.authorization }));
}

// Bringing a file in from a link (jobs.ts): what the link leads to, then its parts into the
// signed links storage gave us for them.
export type RelayImport = {
  inspect: (sourceUrl: string) => Promise<InspectResult>;
  parts: (input: { sourceUrl: string; size: number; partSize: number; parts: Array<{ part_number: number; url: string }> }) => Promise<ImportResult>;
};

export function importRelay(setting: Settings, http: typeof fetch = fetch): RelayImport | undefined {
  const call = caller(setting, http);
  return call && {
    inspect: (sourceUrl) => call<InspectResult>("/inspect", { source_url: sourceUrl }),
    parts: (input) => call<ImportResult>("/import", { source_url: input.sourceUrl, size: input.size, part_size: input.partSize, parts: input.parts }),
  };
}
