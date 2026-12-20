import type { ReactNode } from "react";
import { LocalTime } from "@/components/beta/local-time";

// How long ago a conversation or message was: "now", "5m", "3h", then its date. The date is
// the person's own, written by the browser: the server only knows UTC, where a message from
// the evening is already on the next day.
export function ago(iso: string, now = Date.now()): ReactNode {
  const m = Math.round((now - Date.parse(iso)) / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  if (m < 1440) return `${Math.round(m / 60)}h`;
  return <LocalTime iso={iso} style="date" />;
}
