import { Fraunces as FrauncesFont } from "next/font/google";
import localFont from "next/font/local";

// The landing pages' faces. Next.js fetches every font in a file early on every page that uses
// any of them, so the ones every page needs live apart, in root-fonts.ts.

// The landing's wordmark face (wide-tracked serif, like the Manor lockup).
export const Fraunces = FrauncesFont({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-fraunces", display: "swap" });

// The landing's dotted words. Declared here and not taken from geist/font/pixel, because
// importing one face from there makes every page fetch all five.
export const GeistPixelGrid = localFont({
  src: "../../node_modules/geist/dist/fonts/geist-pixel/GeistPixel-Grid.woff2",
  variable: "--font-geist-pixel-grid",
  weight: "500",
  adjustFontFallback: false,
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Monaco", "Consolas", "monospace"],
});
