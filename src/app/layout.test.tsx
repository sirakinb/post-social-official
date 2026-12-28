import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RootLayout, { metadata } from "./layout";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

// next/script adds its tag in the browser, so show it as a plain tag to see what it was given.
vi.mock("next/script", () => ({ default: (props: Record<string, string>) => createElement("script", props) }));
vi.mock("./root-fonts", () => ({ GeistSans: { variable: "font-sans" }, GeistMono: { variable: "font-mono" } }));

afterEach(() => vi.unstubAllEnvs());

describe("site title", () => {
  it("says what Post Social is and names the apps it works with, in search results and on share cards", () => {
    const title = "Post Social: social media scheduler for Claude, ChatGPT and AI agents";
    expect(metadata.title).toBe(title);
    expect(metadata.openGraph?.title).toBe(title);
    expect(metadata.twitter?.title).toBe(title);
  });
});

describe("RootLayout analytics", () => {
  it("loads DataFast on the live site", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "production");
    const html = renderToStaticMarkup(<RootLayout>x</RootLayout>);
    expect(html).toContain("https://datafa.st/js/script.js");
    expect(html).toContain('data-website-id="dfid_ev0xid7Q3dcHOMtmozFCa"');
    expect(html).toContain('data-domain="postsocial.xyz"');
  });

  it("does not load it on previews or staging", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "preview");
    expect(renderToStaticMarkup(<RootLayout>x</RootLayout>)).not.toContain("datafa.st");
  });
});

describe("RootLayout affiliate tracking", () => {
  it("loads Rewardful with the public key on every environment", () => {
    for (const env of ["production", "preview"]) {
      vi.stubEnv("NEXT_PUBLIC_APP_ENV", env);
      const html = renderToStaticMarkup(<RootLayout>x</RootLayout>);
      expect(html).toContain("https://r.wdfl.co/rw.js");
      expect(html).toContain('data-rewardful="a0dcca"');
    }
  });
});
