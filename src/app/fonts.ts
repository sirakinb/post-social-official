import { Fraunces as FrauncesFont } from "next/font/google";
import localFont from "next/font/local";

export { GeistSans } from "geist/font/sans";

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

// Only small labels use this face, so unlike geist/font/mono it isn't fetched ahead of
// everything else on every page.
export const GeistMono = localFont({
  src: "../../node_modules/geist/dist/fonts/geist-mono/GeistMono-Variable.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Monaco", "Consolas", "monospace"],
});
