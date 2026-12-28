import localFont from "next/font/local";

// The faces every page uses (src/app/layout.tsx). The landing pages' own are in fonts.ts.
export { GeistSans } from "geist/font/sans";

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
