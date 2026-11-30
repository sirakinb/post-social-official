import { afterEach, describe, expect, it, vi } from "vitest";
import { challengeResponse } from "@/lib/openai-apps-challenge";
import { GET } from "./route";

describe("OpenAI domain check", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("returns exactly the token as plain text", async () => {
    vi.stubEnv("OPENAI_APPS_CHALLENGE", "  abc123token\n");
    const response = GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await response.text()).toBe("abc123token");
  });

  it("is not found until the token is set", async () => {
    expect(challengeResponse(undefined).status).toBe(404);
    expect(challengeResponse("   ").status).toBe(404);
  });
});
