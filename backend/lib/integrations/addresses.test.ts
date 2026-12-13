import { describe, expect, it } from "vitest";
import { privateAddress, webhookAddress } from "./addresses";

describe("addresses a webhook may be sent to", () => {
  it("refuses private, loopback, link-local and other inside addresses", () => {
    for (const ip of ["10.0.0.5", "127.0.0.1", "169.254.169.254", "172.16.0.1", "172.31.255.255", "192.168.1.1", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "198.18.0.1",
      "::1", "::", "fc00::1", "fd12:3456::1", "fe80::1", "ff02::1", "::ffff:10.0.0.1", "::ffff:169.254.169.254", "64:ff9b::10.0.0.1", "2001:db8::1", "not-an-ip", ""]) {
      expect(privateAddress(ip), ip).toBe(true);
    }
  });

  it("allows public addresses", () => {
    for (const ip of ["8.8.8.8", "172.15.0.1", "172.32.0.1", "100.63.0.1", "192.169.0.1", "2606:4700:4700::1111", "::ffff:8.8.8.8"]) expect(privateAddress(ip), ip).toBe(false);
  });

  it("takes an https address on a public host, and says why not otherwise", () => {
    expect(webhookAddress(" https://hooks.zapier.com/hooks/catch/1/abc/#x ")).toEqual({ url: "https://hooks.zapier.com/hooks/catch/1/abc/" });
    expect(webhookAddress("https://8.8.8.8/hook")).toEqual({ url: "https://8.8.8.8/hook" });
    const problem = (value: unknown) => (webhookAddress(value) as { problem: string }).problem;
    expect(problem("http://example.com/hook")).toMatch(/https/);
    expect(problem("https://user:pw@example.com/hook")).toMatch(/username or password/);
    expect(problem("nonsense")).toMatch(/isn't a web address/);
    expect(problem("")).toMatch(/Add the web address/);
    expect(problem(42)).toMatch(/Add the web address/);
    for (const inside of ["https://localhost/x", "https://127.0.0.1/x", "https://0x7f.0.0.1/x", "https://2130706433/x", "https://[::1]/x", "https://169.254.169.254/latest/meta-data", "https://10.0.3.7:5432/",
      "https://db.internal/x", "https://printer.local/x", "https://intranet/x", "https://[::ffff:10.0.0.1]/x", "https://[fd00::1]/x"]) {
      expect(problem(inside), inside).toMatch(/isn't reachable from the internet/);
    }
  });
});
