import type { Scheduler } from "@/components/scheduler-logo";

// The pricing guides at /guides/<tool>-pricing: what another tool costs, plan by plan. Adding a
// guide here lists it in the directory at /guides, the sitemap, llms.txt and the related links
// of its neighbours. Its text is one file in src/content/pricing-guides; a test keeps the two
// lists the same.
// `rival` is the tool's name in addresses, the same as in /alternatives/<rival> and
// /compare/<rival>, so those pages and this one link to each other.
// `updated` is the day the page last changed (YYYY-MM-DD), for the sitemap: set it to the day
// you change the page's text or figures.
export const GUIDES_PATH = "/guides";
export const GUIDES_TITLE = "Pricing guides";
export const GUIDES_DESCRIPTION = "What social media tools cost, plan by plan: free plans, trials and the fees on top, read from each tool's own pricing page, with the same accounts priced on Post Social.";
export const GUIDES_UPDATED = "2026-12-29"; // the day the list page itself last changed

export const PRICING_GUIDES: { href: string; rival: string; title: string; summary: string; logos: Scheduler[]; updated: string }[] = [
  {
    href: "/guides/manychat-pricing",
    rival: "manychat",
    title: "ManyChat pricing",
    logos: ["ManyChat"],
    updated: "2026-12-29",
    summary: "What each ManyChat plan costs billed monthly and yearly, what the free plan and the 14-day trial cover, and what extra contacts and inbox seats add.",
  },
  {
    href: "/guides/hootsuite-pricing",
    rival: "hootsuite",
    title: "Hootsuite pricing",
    logos: ["Hootsuite"],
    updated: "2026-12-30",
    summary: "What each Hootsuite plan costs billed monthly and yearly, how per-user seats add up, what the 14-day trial covers, and its nonprofit prices.",
  },
  {
    href: "/guides/metricool-pricing",
    rival: "metricool",
    title: "Metricool pricing",
    logos: ["Metricool"],
    updated: "2026-12-31",
    summary: "What Metricool costs for 5 to 50 brands billed monthly and yearly, what the free plan covers, and what the X, Flows and analytics add-ons put on top.",
  },
  {
    href: "/guides/buffer-pricing",
    rival: "buffer",
    title: "Buffer pricing",
    logos: ["Buffer"],
    updated: "2027-01-01",
    summary: "What Buffer costs per channel on Essentials and Team billed monthly and yearly, where the Free plan stops, and what upgrading does to the three free channels.",
  },
];

export const guidePath = (slug: string) => `${GUIDES_PATH}/${slug}`;
