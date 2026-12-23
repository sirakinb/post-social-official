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
  {
    href: "/alternatives/manychat",
    title: "ManyChat alternatives",
    logos: ["ManyChat"],
    summary: "Seven tools that DM people who comment a keyword, with what ManyChat's plans cost and what each one gives you for free.",
  },
  {
    href: "/alternatives/buffer",
    title: "Buffer alternatives",
    logos: ["Buffer"],
    summary: "Seven schedulers for when Buffer's queue is full or each new channel adds to the bill.",
  },
  {
    href: "/alternatives/metricool",
    title: "Metricool alternatives",
    logos: ["Metricool"],
    summary: "Six tools to consider if you post to LinkedIn or X, or run more than one account on a network.",
  },
  {
    href: "/alternatives/blotato",
    title: "Blotato alternatives",
    logos: ["Blotato"],
    summary: "Six ways to post and reply through an AI agent, with free options and what five accounts cost.",
  },
];
