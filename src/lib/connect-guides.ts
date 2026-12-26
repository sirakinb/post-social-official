import type { Question } from "@/components/compare/parts";
import { chatgptInstagram } from "@/content/connect/chatgpt-instagram";
import { chatgptLinkedin } from "@/content/connect/chatgpt-linkedin";
import { chatgptTiktok } from "@/content/connect/chatgpt-tiktok";
import { claudeInstagram } from "@/content/connect/claude-instagram";
import { claudeLinkedin } from "@/content/connect/claude-linkedin";
import { claudeTiktok } from "@/content/connect/claude-tiktok";

// Guides for connecting one AI app to one network (/connect/<slug>). Adding one here gives it a
// page, a card on /connect, a sitemap entry, a Markdown version and a line in llms.txt.
export type ConnectGuide = {
  slug: string;
  app: "Claude" | "ChatGPT";
  network: "Instagram" | "TikTok" | "LinkedIn";
  updated: string; // the day this guide's content last changed, as an ISO day ("2026-12-25")
  title: string; // for search results
  description: string; // also the text on its card
  answer: string; // the short answer, first on the page
  need: string[];
  steps: { title: string; text: string }[];
  asks: { say: string; then: string }[];
  can: string[];
  cannot: string[];
  control: string[];
  cost: string;
  questions: Question[];
};

export const CONNECT_PATH = "/connect";
export const CONNECT_TITLE = "Connect your AI to your social accounts";
export const CONNECT_DESCRIPTION = "Step-by-step guides for connecting Claude and ChatGPT to Instagram, TikTok and LinkedIn, so you can post, schedule, reply and read your results by asking.";
export const connectPath = (slug: string) => `${CONNECT_PATH}/${slug}`;
export const connectName = (guide: Pick<ConnectGuide, "app" | "network">) => `Connect ${guide.app} to ${guide.network}`;

export const CONNECT_GUIDES: ConnectGuide[] = [claudeInstagram, chatgptInstagram, claudeTiktok, chatgptTiktok, claudeLinkedin, chatgptLinkedin];
export const connectGuide = (slug: string) => CONNECT_GUIDES.find((guide) => guide.slug === slug);
