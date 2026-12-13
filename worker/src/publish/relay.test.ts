// @vitest-environment node
import { describe, expect, it } from "vitest";
import { importRelay, mediaRelay } from "./relay";

const settings = (values: Record<string, string>) => (name: string) => {
  if (!(name in values)) throw new Error(`Missing setting ${name}`);
  return values[name];
};
const input = { sourceUrl: "https://a.r2.cloudflarestorage.com/b/k?sig=1", uploadUrl: "https://www.googleapis.com/upload/youtube/v3/videos?upload_id=u", size: 10, offset: 0, authorization: "Bearer t" };

describe("mediaRelay", () => {
  it("is off unless both the address and the secret are set", () => {
    expect(mediaRelay(settings({}))).toBeUndefined();
    expect(mediaRelay(settings({ MEDIA_RELAY_URL: "https://relay.example" }))).toBeUndefined();
    expect(mediaRelay(settings({ MEDIA_RELAY_URL: "http://relay.example", MEDIA_RELAY_SECRET: "s" }))).toBeUndefined();
    expect(mediaRelay(settings({ MEDIA_RELAY_URL: "https://relay.example", MEDIA_RELAY_SECRET: "s" }))).toBeTypeOf("function");
  });

  it("calls the relay with the secret and passes on its answer", async () => {
    const seen: Array<{ url: string; auth: string | null; body: unknown }> = [];
    const http = (async (url: string | URL | Request, init: RequestInit = {}) => {
      seen.push({ url: String(url), auth: new Headers(init.headers).get("authorization"), body: JSON.parse(String(init.body)) });
      return Response.json({ status: "copied", offset: 5 });
    }) as typeof fetch;
    const relay = mediaRelay(settings({ MEDIA_RELAY_URL: "https://relay.example/", MEDIA_RELAY_SECRET: "s3cret" }), http)!;
    expect(await relay(input)).toEqual({ status: "copied", offset: 5 });
    expect(seen).toEqual([{ url: "https://relay.example/copy", auth: "Bearer s3cret", body: { source_url: input.sourceUrl, upload_url: input.uploadUrl, size: 10, offset: 0, authorization: "Bearer t" } }]);
  });

  it("throws when the relay doesn't answer properly, so the caller sends the bytes itself", async () => {
    const relay = mediaRelay(settings({ MEDIA_RELAY_URL: "https://relay.example", MEDIA_RELAY_SECRET: "s" }), (async () => new Response("no", { status: 502 })) as typeof fetch)!;
    await expect(relay(input)).rejects.toThrow("The media relay answered 502.");
  });
});

describe("importRelay", () => {
  it("is off without the settings, and otherwise asks the relay about a link and for its parts", async () => {
    expect(importRelay(settings({}))).toBeUndefined();
    const seen: Array<{ url: string; body: unknown }> = [];
    const http = (async (url: string | URL | Request, init: RequestInit = {}) => {
      seen.push({ url: String(url), body: JSON.parse(String(init.body)) });
      return Response.json(String(url).endsWith("/inspect") ? { status: "ok", url: "https://cdn.example.com/a.mp4", content_type: "video/mp4", size: 10, ranges: true } : { status: "copied", parts: [{ part_number: 1, etag: '"e"' }] });
    }) as typeof fetch;
    const relay = importRelay(settings({ MEDIA_RELAY_URL: "https://relay.example", MEDIA_RELAY_SECRET: "s" }), http)!;
    expect(await relay.inspect("https://cdn.example.com/a.mp4")).toMatchObject({ status: "ok", size: 10 });
    const parts = [{ part_number: 1, url: "https://a.r2.cloudflarestorage.com/b/k?partNumber=1" }];
    expect(await relay.parts({ sourceUrl: "https://cdn.example.com/a.mp4", size: 10, partSize: 8388608, parts })).toEqual({ status: "copied", parts: [{ part_number: 1, etag: '"e"' }] });
    expect(seen).toEqual([
      { url: "https://relay.example/inspect", body: { source_url: "https://cdn.example.com/a.mp4" } },
      { url: "https://relay.example/import", body: { source_url: "https://cdn.example.com/a.mp4", size: 10, part_size: 8388608, parts } },
    ]);
  });
});
