// Which addresses a webhook may be sent to. The worker runs inside our AWS network, next to
// the database and the cloud's own metadata service, so a webhook must never reach a private,
// loopback or link-local address: checked when the address is saved (the name) and again when
// the connection is opened (every IP the name resolves to; worker/src/leads/safe-post.ts).

function ipv4Parts(ip: string) {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!match) return null;
  const parts = match.slice(1).map(Number);
  return parts.every((n) => n <= 255) ? parts : null;
}

function privateV4([a, b]: number[]) {
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 || // this network, private, loopback, multicast and reserved
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local, where cloud metadata lives
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0)) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

// True for any IP address a webhook must not be sent to. Anything that isn't a plain public
// IPv4 or IPv6 address counts as private.
export function privateAddress(ip: string): boolean {
  const v4 = ipv4Parts(ip);
  if (v4) return privateV4(v4);
  const text = ip.toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];
  if (!/^[0-9a-f:.]+$/.test(text) || !text.includes(":")) return true;
  // IPv4 written inside IPv6 (::ffff:10.0.0.1, 64:ff9b::10.0.0.1): judged as that IPv4 address.
  const tail = /:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(text);
  if (tail) {
    const inner = ipv4Parts(tail[1]);
    return !inner || privateV4(inner);
  }
  if (text === "::" || text === "::1") return true;
  const first = parseInt(text.split(":")[0] || "0", 16);
  if (text.startsWith("::")) return true; // IPv4-compatible and other special low ranges
  return (
    (first & 0xfe00) === 0xfc00 || // unique local fc00::/7
    (first & 0xffc0) === 0xfe80 || // link-local fe80::/10
    (first & 0xff00) === 0xff00 || // multicast
    first === 0x2001 && /^2001:0?db8:/.test(text) || // documentation
    first === 0x64 // 64:ff9b::/96 NAT64, which can map onto private IPv4
  );
}

// A webhook's address as it will be saved: https, a public host name or public IP, no login in
// the link. Returns the cleaned address, or a plain-words reason it can't be used.
export function webhookAddress(value: unknown): { url: string } | { problem: string } {
  if (typeof value !== "string" || !value.trim()) return { problem: "Add the web address to send leads to." };
  if (value.length > 2000) return { problem: "Keep the web address to 2,000 characters." };
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return { problem: "That isn't a web address." };
  }
  if (url.protocol !== "https:") return { problem: "The web address must start with https://." };
  if (url.username || url.password) return { problem: "The web address can't hold a username or password." };
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const bare = host.replace(/^\[|\]$/g, "");
  const isIp = Boolean(ipv4Parts(bare)) || bare.includes(":");
  if (isIp ? privateAddress(bare) : !host.includes(".") || /(^|\.)(localhost|local|internal|lan|home|corp|intranet)$/.test(host)) {
    return { problem: "That address isn't reachable from the internet." };
  }
  url.hash = "";
  return { url: url.toString() };
}
