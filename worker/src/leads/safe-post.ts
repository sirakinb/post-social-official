// A POST to an address a customer typed in (a webhook). The worker sits inside our AWS
// network, so the connection itself refuses private, loopback and link-local addresses: the
// host name is resolved here and every address it gives is checked at the moment of
// connecting, so a name that points somewhere public when saved and somewhere private later
// still can't reach inside. Redirects are not followed. The answer's body is read up to a
// small limit and thrown away.
import { lookup as dnsLookup } from "node:dns";
import { request } from "node:https";
import type { LookupFunction } from "node:net";
import { privateAddress } from "../../../backend/lib/integrations/addresses";

export type PostResult = { status: number } | { error: string };
export type SafePost = (url: string, headers: Record<string, string>, body: string, timeoutMs?: number) => Promise<PostResult>;

// DNS for the connection: fails when any address the name resolves to is one we never call.
const publicOnly: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...(typeof options === "object" ? options : {}), all: true }, (error, addresses) => {
    if (error) return callback(error, "", 4);
    const list = Array.isArray(addresses) ? addresses : [{ address: String(addresses), family: 4 }];
    if (!list.length || list.some((a) => privateAddress(a.address))) {
      return callback(Object.assign(new Error("That address isn't reachable from the internet."), { code: "EPRIVATE" }), "", 4);
    }
    // Node asks for one address or all of them, depending on its version and options.
    if (typeof options === "object" && options.all) return (callback as unknown as (e: null, a: typeof list) => void)(null, list);
    callback(null, list[0].address, list[0].family);
  });
};

export const safePost: SafePost = (url, headers, body, timeoutMs = 10_000) =>
  new Promise((resolve) => {
    let target: URL;
    try {
      target = new URL(url);
    } catch {
      return resolve({ error: "That isn't a web address." });
    }
    if (target.protocol !== "https:") return resolve({ error: "The web address must start with https://." });
    // An IP written straight into the address never goes through DNS, so it is checked here.
    const literal = target.hostname.replace(/^\[|\]$/g, "");
    if ((/^[0-9.]+$/.test(literal) || literal.includes(":")) && privateAddress(literal)) return resolve({ error: "That address isn't reachable from the internet." });
    const req = request(
      target,
      { method: "POST", headers: { ...headers, "Content-Length": String(Buffer.byteLength(body)) }, lookup: publicOnly, timeout: timeoutMs },
      (response) => {
        let seen = 0;
        response.on("data", (chunk: Buffer) => {
          seen += chunk.length;
          if (seen > 65_536) response.destroy();
        });
        const done = () => resolve({ status: response.statusCode ?? 0 });
        response.on("end", done);
        response.on("close", done);
        response.on("error", done);
      },
    );
    req.on("timeout", () => req.destroy(new Error("It didn't answer in time.")));
    req.on("error", (error: Error) => resolve({ error: error.message.slice(0, 200) }));
    req.end(body);
  });
