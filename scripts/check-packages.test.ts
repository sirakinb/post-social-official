// @vitest-environment node
import { describe, expect, it } from "vitest";
import { problems } from "./check-packages.mjs";

const flaw = (name: string, severity: string, id: string) => ({ name, severity, url: `https://github.com/advisories/${id}`, title: `${name} flaw` });
const report = (...via: unknown[]) => ({ vulnerabilities: { a: { via }, b: { via: ["a"] } } });

describe("problems", () => {
  it("lists serious flaws once and leaves out the rest", () => {
    expect(problems(report(flaw("ws", "high", "GHSA-1"), flaw("ws", "high", "GHSA-1"), flaw("semver", "moderate", "GHSA-2")), [])).toEqual([
      { advisory: "GHSA-1", package: "ws", severity: "high", title: "ws flaw" },
    ]);
    expect(problems({ vulnerabilities: {} }, [])).toEqual([]);
  });

  it("lets an accepted flaw through until its date, for that package only", () => {
    const accepted = [{ advisory: "GHSA-1", package: "zod", reason: "no fix", until: "2027-01-31" }];
    expect(problems(report(flaw("zod", "high", "GHSA-1")), accepted, "2027-01-31")).toEqual([]);
    expect(problems(report(flaw("zod", "high", "GHSA-1")), accepted, "2027-02-01")).toHaveLength(1);
    expect(problems(report(flaw("other", "high", "GHSA-1")), accepted, "2027-01-01")).toHaveLength(1);
  });

  it("fails when npm gives no report, instead of passing", () => {
    expect(() => problems({ error: { code: "ENOTFOUND" } })).toThrow("no report");
  });
});
