import type { Scheduler } from "@/components/scheduler-logo";

// Adding an alternatives page here lists it in the directory, footer and sitemap.
// `logos` are the marks shown on its card: the scheduler people are moving away from.
export const ALTERNATIVES: { href: string; title: string; summary: string; logos: Scheduler[] }[] = [
  {
    href: "/alternatives/postiz",
    title: "Postiz alternatives",
    logos: ["Postiz"],
    summary: "Seven schedulers to consider instead of Postiz, with what each is best for and what five accounts cost.",
  },
];
