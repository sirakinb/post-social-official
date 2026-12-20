import { describe, expect, it, vi } from "vitest";
import { loadAcrossZones } from "@/test/across-zones";
import { Composer } from "./composer";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../actions", () => ({ sendMessage: vi.fn(), setConversationStatus: vi.fn() }));

describe("the inbox reply box", () => {
  it("loads without a mismatch when the browser's time zone differs from the server's", async () => {
    // The reply window closes at 9:30 pm on Saturday in New York: already Sunday in UTC.
    const page = await loadAcrossZones(<Composer conversationId="c1" canReply replyUntil="2026-11-15T02:30:00Z" readOnly={false} />);
    expect(page.errors).toEqual([]);
    // The server leaves the time out; the browser writes it in the person's own zone.
    expect(page.serverHtml).not.toContain("2:30");
    expect(page.container.textContent).toContain("You can reply until Sat 9:30 PM");
    page.unmount();
  });
});
