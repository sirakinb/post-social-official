// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({ callServer: vi.fn() }));
vi.mock("@/lib/beta/workspace", () => server);

import { inboxAccounts } from "./inbox-nav";

const ROWS = [
  { id: "a1", platform: "instagram", handle: "ada", display_name: "Ada", external_account_id: "17890" },
  { id: "a2", platform: "linkedin", handle: "ada-b", display_name: "Ada B", external_account_id: "person:abc" },
  { id: "a3", platform: "linkedin", handle: "pentridge", display_name: "Pentridge", external_account_id: "organization:42" },
];
const SHOWN = [
  { id: "a1", platform: "instagram", handle: "ada", display_name: "Ada" },
  { id: "a3", platform: "linkedin", handle: "pentridge", display_name: "Pentridge" },
];

beforeEach(() => server.callServer.mockReset());

describe("the inbox's accounts", () => {
  it("come from our API, keeping LinkedIn Company Pages only", async () => {
    server.callServer.mockResolvedValue({ accounts: ROWS });
    expect(await inboxAccounts("w1", "a3")).toEqual({ accounts: SHOWN, account: "a3" });
    expect(await inboxAccounts("w1", "not-one-of-them")).toEqual({ accounts: SHOWN, account: null });
    expect(server.callServer).toHaveBeenCalledWith("inbox_accounts", { workspace_id: "w1" });
  });

  it("show none, rather than failing the page, when the read doesn't come back", async () => {
    server.callServer.mockResolvedValue(null);
    expect(await inboxAccounts("w1")).toEqual({ accounts: [], account: null });
  });
});
