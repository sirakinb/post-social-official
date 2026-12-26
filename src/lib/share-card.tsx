import { ImageResponse } from "next/og";

// The share card (1200 x 630) a page shows when its link is posted somewhere: drawn from the
// page's title, so every page gets its own. One drawing for the whole public site; each route
// has a small opengraph-image.tsx (and a twitter-image.tsx that points to it) saying what to
// write on it.
//
// Why pages need their own: a page that sets `openGraph` or `twitter` in its metadata replaces
// the site's whole entry, and the site-wide picture (src/app/opengraph-image.jpg) goes with it.
// A card file beside the page puts a picture back.
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export type ShareCard = {
  /** The page's title, in large type. */
  title: string;
  /** The part of the site, top right: "Alternatives", "Blog / Guides". */
  section: string;
  /** Where the page lives, bottom right: "postsocial.xyz/tools". */
  address: string;
  /** Optional small text, bottom left: a post's day. */
  note?: string;
};

export function ShareCardArt({ title, section, address, note = "" }: ShareCard) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "72px 80px",
        color: "#FAF6F0",
        backgroundColor: "#0B0816",
        backgroundImage: "radial-gradient(circle at 15% 110%, rgba(255,170,100,0.32), transparent 55%), radial-gradient(circle at 85% -10%, rgba(155,108,255,0.45), transparent 55%)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", fontSize: 26, letterSpacing: 9, textTransform: "uppercase" }}>Post Social</div>
        <div style={{ display: "flex", fontSize: 22, letterSpacing: 5, textTransform: "uppercase", color: "#FFC48A" }}>{section}</div>
      </div>
      <div style={{ display: "flex", fontSize: 76, lineHeight: 1.08, letterSpacing: -2.5, maxWidth: 1000 }}>{title}</div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 26, color: "rgba(250,246,240,0.65)" }}>
        <div style={{ display: "flex" }}>{note}</div>
        <div style={{ display: "flex" }}>{address}</div>
      </div>
    </div>
  );
}

export const shareCard = (card: ShareCard) => new ImageResponse(<ShareCardArt {...card} />, size);
