import { NextResponse, type NextRequest } from "next/server";
import { sessionToken, signedOutPath } from "@/lib/sign-in/session";

// "Download emails (CSV)": the workspace's contacts that have an email, as a file. The `api`
// function builds it with the signed-in person's own access, so they get only their
// workspace's contacts; this route hands it to the browser as a download. Never cached.
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const token = await sessionToken();
  if (!token) return NextResponse.redirect(new URL(await signedOutPath("/beta/inbox/contacts"), url.origin));
  const base = process.env.API_BASE_URL;
  const pick = (name: string) => url.searchParams.get(name) || undefined;
  const response = base
    ? await fetch(`${base}/keys`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "export_contact_emails", workspace_id: pick("workspace_id"), account_id: pick("account"), tag: pick("tag"), automation_id: pick("automation") }),
        cache: "no-store",
      }).catch(() => null)
    : null;
  const data = response?.ok ? ((await response.json().catch(() => null)) as { csv?: string } | null) : null;
  if (typeof data?.csv !== "string") {
    return new NextResponse("The file couldn't be made just now. Go back and try again, and if it keeps happening, contact support.", { status: response?.status === 403 || response?.status === 404 ? 404 : 502, headers: { "Cache-Control": "no-store" } });
  }
  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(data.csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="post-social-emails-${day}.csv"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
