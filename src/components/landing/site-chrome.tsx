import Link from "next/link";
import { Waitlist } from "@/components/landing/waitlist";
import { CONNECT_APPS } from "@/lib/connect-apps";
import { BETA_LOGIN, BETA_SIGNUP, signupOpen } from "@/lib/insforge/auth-rules";
import { cn } from "@/lib/utils";

// The landing's header, footer and main button, shared with the pricing page so both look the same.

const SECTIONS = [
  { label: "AI agents", id: "agents" },
  { label: "How it works", id: "how-it-works" },
  { label: "Features", id: "features" },
  { label: "Platforms", id: "platforms" },
];

export function Label({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("lp-label", className)}>{children}</p>;
}

// The main button: "Start for free" once sign-up is open, the waitlist until then.
export function PrimaryCta({ variant = "lantern", label }: { variant?: "lantern" | "compact"; label?: string }) {
  if (!signupOpen()) return <Waitlist variant={variant} label={label} />;
  return (
    <Link href={BETA_SIGNUP} className={variant === "compact" ? "lp-lantern inline-flex rounded-full px-4 py-1.5 text-[12px]" : "lp-lantern inline-flex h-11 items-center rounded-full px-5 text-sm"}>
      Start for free
    </Link>
  );
}

// On the landing the section links are in-page anchors; elsewhere they lead back to the landing.
export function SiteHeader({ onLanding = false }: { onLanding?: boolean }) {
  const nav = [
    ...SECTIONS.map((s) => ({ label: s.label, href: `${onLanding ? "" : "/"}#${s.id}` })),
    { label: "Pricing", href: "/pricing" },
    { label: "FAQ", href: `${onLanding ? "" : "/"}#faq` },
    { label: "Docs", href: "/docs" },
  ];
  return (
    <header className="relative z-20 mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
      <Link href="/" className="inline-flex items-center gap-2.5" aria-label="Post Social home">
        {/* eslint-disable-next-line @next/next/no-img-element -- tiny static svg */}
        <img src="/post-social-icon.svg" alt="" className="size-7 rounded-[8px]" />
        <span className="lp-wordmark hidden text-[13px] sm:inline">Post Social</span>
      </Link>
      <nav aria-label="Landing page" className="lp-glass hidden items-center rounded-full px-1.5 py-1 lg:flex">
        {nav.map((item) => (
          <Link key={item.label} href={item.href} className="rounded-full px-3.5 py-1.5 text-[13px] text-[#FAF6F0]/70 transition hover:bg-white/[0.06] hover:text-[#FAF6F0]">
            {item.label}
          </Link>
        ))}
      </nav>
      <div className="flex items-center gap-2">
        <Link href={BETA_LOGIN} className="rounded-full px-3 py-1.5 text-[13px] text-[#FAF6F0]/70 transition hover:text-[#FAF6F0]">
          Sign in
        </Link>
        <PrimaryCta variant="compact" />
      </div>
    </header>
  );
}

// The footer's four columns. Every link is a page or section that exists today; a column
// grows here as the site does. "Works with" is the short list of /docs/connect (CONNECT_APPS).
const FOOTER_COLUMNS: { title: string; links: { label: string; href: string; more?: boolean }[] }[] = [
  {
    title: "Product",
    links: [
      { label: "How it works", href: "/#how-it-works" },
      { label: "Features", href: "/#features" },
      { label: "Platforms", href: "/#platforms" },
      { label: "Comment to DM", href: "/#automations" },
      { label: "Pricing", href: "/pricing" },
      { label: "Changelog", href: "/changelog" },
    ],
  },
  {
    title: "Works with",
    links: [
      ...["claude", "chatgpt", "muse", "grok"].map((id) => ({ label: CONNECT_APPS.find((app) => app.id === id)!.name, href: `/docs/connect#${id}` })),
      { label: "All apps", href: "/docs/connect", more: true },
    ],
  },
  {
    title: "Developers",
    links: [
      { label: "Docs", href: "/docs" },
      { label: "Quickstart", href: "/docs/quickstart" },
      { label: "REST API", href: "/docs/api" },
      { label: "Agent tools", href: "/docs/tools" },
      { label: "Command line", href: "/docs/cli" },
    ],
  },
  {
    title: "Resources",
    links: [
      { label: "Blog", href: "/blog" },
      { label: "Connect guides", href: "/connect" },
      { label: "MCP servers", href: "/mcp-servers" },
      { label: "Free tools", href: "/tools" },
      { label: "Skills", href: "/skills" },
      { label: "Affiliates", href: "/affiliates" },
      { label: "Compare", href: "/compare" },
      { label: "Alternatives", href: "/alternatives" },
      { label: "Pricing guides", href: "/guides" },
    ],
  },
];

// Two bands: where things are (the brand and four columns), then the small print. Compare,
// Alternatives and Pricing guides are one link each, to their directory pages, which list
// every page.
export function SiteFooter() {
  return (
    <footer className="border-t border-white/[0.07]">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-10 px-5 py-12 sm:px-8 md:grid-cols-4 lg:grid-cols-[1.5fr_repeat(4,1fr)]">
        <div className="col-span-2 md:col-span-4 lg:col-span-1">
          <div className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element -- tiny static svg */}
            <img src="/post-social-icon.svg" alt="" className="size-6 rounded-[7px]" />
            <span className="lp-wordmark text-[12px]">Post Social</span>
          </div>
          <p className="mt-3 max-w-xs text-sm text-[#FAF6F0]/55">Social media management for AI-native creators and operators.</p>
        </div>
        {FOOTER_COLUMNS.map(({ title, links }) => (
          <nav key={title} aria-label={title} className="flex flex-col items-start gap-3 text-sm text-[#FAF6F0]/65">
            <p className="font-medium text-[#FAF6F0]">{title}</p>
            {links.map(({ label, href, more }) => (
              <Link key={href} href={href} className={more ? "text-[#FFC48A] hover:underline" : "hover:text-[#FAF6F0]"}>
                {label}{more && <span aria-hidden="true"> →</span>}
              </Link>
            ))}
          </nav>
        ))}
      </div>
      <div className="border-t border-white/[0.07]">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-6 text-xs text-[#FAF6F0]/55 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <span>© 2026 Pentridge Media. All rights reserved.</span>
          <nav aria-label="Legal" className="flex flex-wrap gap-x-5 gap-y-1">
            <Link href="/terms" className="hover:text-[#FAF6F0]/75">Terms</Link>
            <Link href="/privacy" className="hover:text-[#FAF6F0]/75">Privacy</Link>
            <Link href="/data-deletion" className="hover:text-[#FAF6F0]/75">Data deletion</Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
