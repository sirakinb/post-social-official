"use client";

import { useEffect } from "react";
import { reportCrash } from "@/lib/report-crash";

// The last resort, when the site's own frame crashed. It replaces the whole page, so it brings
// its own <html> and styles and depends on nothing else.
export default function GlobalErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => reportCrash(error), [error]);
  return (
    <html lang="en">
      <head>
        <title>This page didn&apos;t load · Post Social</title>
      </head>
      <body style={{ margin: 0, minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 16, textAlign: "center", background: "#0C081A", color: "#F8F6FF", fontFamily: "Arial, Helvetica, system-ui, sans-serif" }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>This page didn&apos;t load</h1>
        <p style={{ margin: "8px 0 24px", maxWidth: 440, lineHeight: 1.5, color: "#AAA3BB" }}>
          Something went wrong on our side. Try again, and if it keeps happening, email{" "}
          <a href="mailto:support@postsocial.xyz" style={{ color: "#AD86FF" }}>support@postsocial.xyz</a>.
        </p>
        <button type="button" onClick={() => retry()} style={{ height: 40, padding: "0 16px", borderRadius: 12, border: "1px solid #55427F", background: "#1B1531", color: "#F8F6FF", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>Try again</button>
      </body>
    </html>
  );
}
