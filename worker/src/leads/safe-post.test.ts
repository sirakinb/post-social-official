import { describe, expect, it } from "vitest";
import { safePost } from "./safe-post";

// No test here reaches the network: each address is refused before a connection opens.
describe("posting to a customer's address", () => {
  it("refuses an address that isn't https", async () => {
    expect(await safePost("http://example.com/hook", {}, "{}")).toEqual({ error: "The web address must start with https://." });
    expect(await safePost("nonsense", {}, "{}")).toEqual({ error: "That isn't a web address." });
  });

  it("refuses an inside IP written straight into the address", async () => {
    for (const url of ["https://127.0.0.1/x", "https://169.254.169.254/latest/meta-data", "https://10.0.3.7:5432/", "https://[::1]/x", "https://[::ffff:10.0.0.1]/x"]) {
      expect(await safePost(url, {}, "{}"), url).toEqual({ error: "That address isn't reachable from the internet." });
    }
  });

  it("refuses a name that resolves to an inside address, at the moment of connecting", async () => {
    expect(await safePost("https://localhost/x", {}, "{}", 3000)).toEqual({ error: "That address isn't reachable from the internet." });
  });
});
