// @vitest-environment node
import { describe, expect, it } from "vitest";
import { TARGET, summarize } from "./aws-load-test.mjs";

const samples = (count: number, ms: number, status = 200) => Array.from({ length: count }, () => ({ ms, status }));

describe("the load test", () => {
  it("only ever calls dev", () => expect(new URL(TARGET).hostname).toBe("api-dev.postsocial.xyz"));

  it("counts answered calls and says when it stops being fine", () => {
    expect(summarize(samples(100, 20), 10)).toEqual({ perSecond: 10, p50: 20, p95: 20, failed: 0, fine: true });
    expect(summarize([...samples(90, 20), ...samples(10, 20, 503)], 10)).toMatchObject({ failed: 10, fine: false });
    expect(summarize(samples(100, 1500), 10).fine).toBe(false);
    expect(summarize([], 10).fine).toBe(false);
  });
});
