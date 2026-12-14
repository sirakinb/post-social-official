// The affiliate referral this browser holds, read on the server. Rewardful's script
// (src/components/rewardful.tsx) keeps it in a cookie it writes itself: the referral as JSON,
// with the referral ID (a UUID) under "id". The server reads it at two moments: when a new
// person's workspace is created, to save it with the workspace, and when a card is added, in
// case the script hasn't filled the form's hidden field yet. The backend checks the ID again.
import { cookies } from "next/headers";

export const REFERRAL_COOKIE = "rewardful.referral";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The referral ID inside the cookie's value, or undefined when there is none worth sending.
// The value may arrive still percent-encoded, depending on who decoded the cookie.
export function referralFromCookie(value: string | undefined): string | undefined {
  if (!value || value.length > 4096) return undefined;
  for (const text of [value, decoded(value)]) {
    try {
      const id = (JSON.parse(text ?? "") as { id?: unknown } | null)?.id;
      if (typeof id === "string" && UUID.test(id)) return id;
    } catch {
      // Not JSON as it stands; try the other reading.
    }
  }
  return undefined;
}

function decoded(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return undefined;
  }
}

// Never in the way of the page or action that asks: no cookie, or no request to read one
// from, is simply no referral.
export async function browserReferral(): Promise<string | undefined> {
  try {
    return referralFromCookie((await cookies()).get(REFERRAL_COOKIE)?.value);
  } catch {
    return undefined;
  }
}
