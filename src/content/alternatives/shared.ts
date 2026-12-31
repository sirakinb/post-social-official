import type { Alternative } from "@/components/compare/alternatives-article";
import { bufferPrice } from "@/lib/buffer-facts";
import { HOOTSUITE_PLANS, HOOTSUITE_SOURCES, HOOTSUITE_TRIAL } from "@/lib/hootsuite-facts";
import { METRICOOL_API_PLAN, METRICOOL_FREE, METRICOOL_SOURCES, metricoolPlan } from "@/lib/metricool-facts";
import { NETWORKS, POSTIZ_PLANS, ourPrice } from "@/lib/postiz-facts";
import { FREE_ACCOUNTS } from "@/lib/pricing";

// What the alternatives pages say about each scheduler in their lists, for five accounts. Read
// from each tool's own pages on this day; the source sits beside each figure.
export const CHECKED = "December 22, 2026";
export const OURS = "www.postsocial.xyz/pricing";
export const HOW_CHECKED = `every price and limit was read from the tool's own site on ${CHECKED}, and the page it came from is linked beside it.`;
export const PRICE_CAPTION = `Prices in USD, billed monthly unless a row says otherwise, before usage fees. Checked on ${CHECKED}.`;

// Post Social's row in a list of schedulers. `about` changes from page to page.
export const postSocial = (bestFor: string, about: Alternative["about"]): Alternative => ({
  name: "Post Social",
  bestFor,
  price: { text: `${ourPrice(5)}/month`, source: OURS },
  free: { text: `Your first ${FREE_ACCOUNTS} accounts stay free, with no limit on scheduled posts.`, source: OURS },
  about,
});

export const OUR_NETWORKS = NETWORKS;

export const BUFFER: Alternative = {
  name: "Buffer",
  bestFor: "A simple queue for up to three channels",
  price: { text: `${bufferPrice(5)}/month on Essentials`, source: "buffer.com/pricing" },
  free: { text: "Up to 3 channels, with 10 scheduled posts per channel.", source: "buffer.com/pricing" },
  about: [{ text: "Buffer bills per channel, $6 a month each for the first ten on Essentials. The API and the MCP server come with every plan, the free one too, and it also publishes to Pinterest, Mastodon and Google Business Profile.", source: "buffer.com/mcp" }],
};

// Metricool's figures come from src/lib/metricool-facts.ts, which /guides/metricool-pricing and
// /compare/metricool read too.
const MC_STARTER = metricoolPlan(5);
export const METRICOOL: Alternative = {
  name: "Metricool",
  bestFor: "Analytics, reports and ad campaigns",
  price: { text: `From $${MC_STARTER.monthly}/month on ${MC_STARTER.name}, for up to ${MC_STARTER.brands} brands`, source: METRICOOL_SOURCES.pricing },
  free: { text: `${METRICOOL_FREE.brands} brand and ${METRICOOL_FREE.postsPerMonth} posts a month, without LinkedIn or X.`, source: METRICOOL_SOURCES.pricing },
  about: [{ text: `Metricool counts brands, not accounts, and a brand holds one profile on each network. It compares you with competitors, builds PDF reports and reads Meta, Google and TikTok ads next to your posts. API access starts on ${METRICOOL_API_PLAN.name}, from $${METRICOOL_API_PLAN.monthly} a month.`, source: METRICOOL_SOURCES.pricing }],
};

export const PUBLER: Alternative = {
  name: "Publer",
  bestFor: "Bulk scheduling and recycling old posts",
  price: { text: "From $5/month on Professional and $10/month on Business. The price rises with the number of accounts.", source: "publer.com/plans" },
  free: { text: "3 accounts, without X, and 10 scheduled posts per account.", source: "publer.com/plans" },
  about: [{ text: "Publer schedules in bulk, recycles posts and also covers Pinterest, Mastodon, Telegram, WordPress and Google Business Profile. Analytics, the API and the MCP server come with Business. The free plan keeps your post history for 24 hours.", source: "publer.com/plans" }],
};

export const ZERNIO: Alternative = {
  name: "Zernio",
  bestFor: "Developers building on an API",
  price: { text: "$18/month", source: "zernio.com/pricing" },
  free: { text: "Your first 2 accounts are free.", source: "zernio.com/pricing" },
  about: [{ text: "Zernio has no plans. Accounts three to ten cost $6 a month each, and every account comes with posting, analytics, the inbox and the full API. It is built with developers in mind.", source: "zernio.com/pricing" }],
};

export const POSTIZ: Alternative = {
  name: "Postiz",
  bestFor: "Many networks, or running it on your own server",
  price: { text: `$${POSTIZ_PLANS[0].price}/month on ${POSTIZ_PLANS[0].name}`, source: "postiz.com/pricing" },
  free: { text: "A 7-day trial. The code is public, so you can also host it yourself.", source: "postiz.com/pricing" },
  about: [{ text: `Postiz posts to more than 30 networks and includes the API and MCP server on every plan. Its plans go by the number of channels: ${POSTIZ_PLANS.map((plan) => `${plan.channels} for $${plan.price}`).join(", ")}. There is also a list of [Postiz alternatives](/alternatives/postiz).`, source: "postiz.com/pricing" }],
};

export const LATER: Alternative = {
  name: "Later",
  bestFor: "Planning by hand, with a link in bio",
  price: { text: "$18.75/month on Starter, billed yearly", source: "later.com/pricing" },
  free: { text: "A 14-day trial.", source: "later.com/pricing" },
  about: [{ text: "Later sells social sets, each with one profile per network, eight in all. Starter covers one set, one user and 30 posts per profile a month, and includes a link in bio page. Extra sets need the Growth plan, at $37.50 a month billed yearly.", source: "later.com/pricing" }],
};

// Hootsuite's figures come from src/lib/hootsuite-facts.ts, which /guides/hootsuite-pricing reads too.
const [HS_ESSENTIALS, HS_STANDARD, , HS_ADVANCED] = HOOTSUITE_PLANS;
export const HOOTSUITE: Alternative = {
  name: "Hootsuite",
  bestFor: "Larger teams with approvals",
  price: { text: `$${HS_ESSENTIALS.yearly}/month on ${HS_ESSENTIALS.name}, billed yearly`, source: HOOTSUITE_SOURCES.plans },
  free: { text: `A ${HOOTSUITE_TRIAL.days}-day trial.`, source: HOOTSUITE_SOURCES.plans },
  about: [{ text: `${HS_ESSENTIALS.name} covers one user and up to five accounts. The inbox starts on ${HS_STANDARD.name}, at $${HS_STANDARD.yearly} per user a month billed yearly, and content approvals on ${HS_ADVANCED.name}, at $${HS_ADVANCED.yearly}.`, source: HOOTSUITE_SOURCES.plans }],
};
