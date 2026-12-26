import type { Scheduler } from "@/components/scheduler-logo";

// Adding a comparison here lists its page in the directory, footer and sitemap.
// `logos` are the marks shown on its card: the two schedulers being compared.
// `updated` is the day the page last changed (YYYY-MM-DD), for the sitemap: set it to the day
// you change the page's text or figures.
export const COMPARISONS: { href: string; title: string; summary: string; logos: Scheduler[]; updated: string }[] = [
  {
    href: "/compare/postiz",
    title: "Post Social vs. Postiz",
    logos: ["Post Social", "Postiz"],
    updated: "2026-12-25",
    summary: "Compare monthly costs for five and ten accounts, free access, supported networks, self-hosting, APIs and MCP.",
  },
  {
    href: "/compare/zernio",
    title: "Post Social vs. Zernio",
    logos: ["Post Social", "Zernio"],
    updated: "2026-12-25",
    summary: "Compare monthly costs for five, ten and twenty accounts, usage fees, supported networks, self-hosting, APIs and MCP.",
  },
  {
    href: "/compare/buffer",
    title: "Post Social vs. Buffer",
    logos: ["Post Social", "Buffer"],
    updated: "2026-12-25",
    summary: "Compare monthly costs from two to twenty-five accounts, the free plans, supported networks, self-hosting, APIs and MCP.",
  },
  {
    href: "/compare/metricool",
    title: "Post Social vs. Metricool",
    logos: ["Post Social", "Metricool"],
    updated: "2026-12-25",
    summary: "Compare monthly costs by account and by brand, the free plans, X and automation add-ons, supported networks, self-hosting, APIs and MCP.",
  },
  {
    href: "/compare/blotato",
    title: "Post Social vs. Blotato",
    logos: ["Post Social", "Blotato"],
    updated: "2026-12-25",
    summary: "Compare monthly costs from two to fifty accounts, a free tier against a 7-day trial, automation fees, supported networks, self-hosting, APIs and MCP.",
  },
  {
    href: "/compare/publer",
    title: "Post Social vs. Publer",
    logos: ["Post Social", "Publer"],
    updated: "2026-12-25",
    summary: "Compare monthly costs from two to twenty-five accounts on both Publer plans, the free plans, supported networks, self-hosting, APIs and MCP.",
  },
];
