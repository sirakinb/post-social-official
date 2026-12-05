import Link from "next/link";
import type { ReactNode } from "react";
import { SiteFooter, SiteHeader } from "@/components/landing/site-chrome";
import { inline, type BlogBlock } from "@/lib/blog";
import { Fraunces, GeistPixelGrid } from "@/app/fonts";

// The blog's pages wear the landing's look: the same header, footer, colours and type.
export function BlogShell({ children }: { children: ReactNode }) {
  return (
    <div className={`lp ${Fraunces.variable} ${GeistPixelGrid.variable} relative isolate min-h-screen overflow-x-clip bg-[#0B0816] text-[#FAF6F0]`}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(60%_60%_at_50%_0%,rgba(155,108,255,0.18),transparent_70%)]" />
      <SiteHeader />
      {children}
      <SiteFooter />
    </div>
  );
}

// Structured data for search engines and AI answers. "<" is escaped so text can never close the tag.
export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

const LINK = "text-[#FFC48A] underline decoration-[#FFC48A]/35 underline-offset-4 transition hover:decoration-[#FFC48A]";

// A post's text with its three marks: `code`, **bold** and [links](address).
export function Rich({ text }: { text: string }) {
  return (
    <>
      {inline(text).map((part, index) => {
        if (part.kind === "code") return <code key={index} className="rounded-md border border-white/10 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[0.86em] text-[#FAF6F0]">{part.text}</code>;
        if (part.kind === "bold") return <strong key={index} className="font-medium text-[#FAF6F0]">{part.text}</strong>;
        if (part.kind === "link") {
          return part.href.startsWith("/") ? (
            <Link key={index} href={part.href} className={LINK}>{part.text}</Link>
          ) : (
            <a key={index} href={part.href} className={LINK} rel="noopener">{part.text}</a>
          );
        }
        return part.text;
      })}
    </>
  );
}

export function Block({ block }: { block: BlogBlock }) {
  if ("p" in block) return <p><Rich text={block.p} /></p>;
  if ("h3" in block) return <h3 className="pt-3 text-lg font-medium tracking-[-0.01em] text-[#FAF6F0]">{block.h3}</h3>;
  if ("code" in block) {
    return (
      <pre className="lp-card overflow-x-auto px-4 py-3.5 font-mono text-[13px] leading-relaxed text-[#FAF6F0]/90">
        <code>{block.code}</code>
      </pre>
    );
  }
  const items = "list" in block ? block.list : block.steps;
  const List = "list" in block ? "ul" : "ol";
  return (
    <List className={`space-y-2 pl-5 marker:text-[#FFC48A]/80 ${"list" in block ? "list-disc" : "list-decimal"}`}>
      {items.map((item) => (
        <li key={item} className="pl-1"><Rich text={item} /></li>
      ))}
    </List>
  );
}
