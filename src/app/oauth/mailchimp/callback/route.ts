import { NextResponse, type NextRequest } from "next/server";
import { sessionToken, signedOutPath } from "@/lib/sign-in/session";

// Where Mailchimp sends the person back after they approve Post Social. The connection is
// finished here as the signed-in person who started it (the `api` function checks that), and
// they land on the Integrations page with the result. Nothing from Mailchimp is kept in the
// address they end up on.
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
  const back = (result: string) => {
    const page = new URL("/beta/integrations", url.origin);
    page.searchParams.set("mailchimp", result);
    return NextResponse.redirect(page, { headers });
  };
  // They pressed Cancel at Mailchimp, or Mailchimp refused.
  if (url.searchParams.get("error") || !url.searchParams.get("code")) return back("cancelled");
  const token = await sessionToken();
  if (!token) return NextResponse.redirect(new URL(await signedOutPath("/beta/integrations"), url.origin), { headers });
  const base = process.env.API_BASE_URL;
  if (!base) return back("failed");
  const response = await fetch(`${base}/keys`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ action: "mailchimp_finish", code: url.searchParams.get("code"), state: url.searchParams.get("state") }),
    cache: "no-store",
  }).catch(() => null);
  if (!response?.ok) return back(response?.status === 400 ? "expired" : "failed");
  return back("connected");
}
