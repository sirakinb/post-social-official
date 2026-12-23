import type { AlternativesContent } from "@/components/compare/alternatives-article";
import { AUTOMATION_PRICES, FREE_ACCOUNTS, automationBill, automationPriceText } from "@/lib/pricing";
import { CHECKED, OUR_NETWORKS, OURS } from "./shared";

// ManyChat's own site turns automated readers away, so its figures come from a price guide that
// lists every plan, and the page says so. Checked against two more guides on the same day.
const GUIDE = "www.featurebase.app/blog/manychat-pricing";
const BILLING = "www.postsocial.xyz/docs/billing";
const AUTOMATIONS = "www.postsocial.xyz/docs/automations";

export const MANYCHAT_PLANS = [
  { name: "Free", price: 0, contacts: 25 },
  { name: "Essential", price: 17, contacts: 250 },
  { name: "Pro", price: 39, contacts: 2500 },
  { name: "Business", price: 99, contacts: 7500 },
  { name: "Advanced", price: 199, contacts: 25000 },
] as const;

const people = (n: number) => n.toLocaleString("en-US");
export const forPeople = (n: number) => {
  const bill = automationBill(n);
  return `$${Number.isInteger(bill) ? bill : bill.toFixed(2)}`;
};

export const manychat: AlternativesContent = {
  slug: "manychat",
  tool: "ManyChat",
  title: "7 best ManyChat alternatives, with prices compared",
  description: "What ManyChat costs, what its free plan still covers, and seven tools that DM people who comment a keyword, with the price and free option of each.",
  intro: "ManyChat sends automatic DMs to people who comment on your posts or write to you. Its free plan now covers 25 people a month. If you want more room before you pay, or one tool that also publishes your posts, these seven are worth a look.",
  howChecked: `every price was read on ${CHECKED}, and the page it came from is linked beside it. ManyChat's own figures come from an independent price guide.`,
  short: {
    text: { text: "ManyChat bills by active contacts, the people your automations deal with in a month. The last column shows what Post Social charges to message as many people.", source: GUIDE },
    caption: "ManyChat plans, billed monthly, and Post Social for as many people",
    columns: ["Plan", "Price a month", "Active contacts", "Post Social for as many"],
    rows: MANYCHAT_PLANS.map(({ name, price, contacts }) => [name, `$${price}`, people(contacts), forPeople(contacts)]),
    note: { text: `Post Social's column is for automated DMs. Your first ${FREE_ACCOUNTS} connected accounts are free, and more accounts are billed on top.`, source: OURS },
  },
  good: [
    { text: "It works on many channels: Instagram, Messenger, TikTok and Telegram, and on Pro also WhatsApp, SMS and email.", source: GUIDE },
    { text: "You build conversations with a drag-and-drop editor, so a flow can branch as much as you like.", source: GUIDE },
    { text: "Teams get inbox seats, and Business adds lead routing.", source: GUIDE },
  ],
  reasons: [
    { text: "The free plan covers 25 active contacts a month, four live automations and two channels. One post that does well can use that up.", source: GUIDE },
    { text: "The bill follows your reach. Essential is $17 for 250 contacts, and each one past that is charged extra.", source: GUIDE },
    { text: "The help center's Claude integration works from the inside out: a ManyChat flow calls Claude with your own API key. That is different from asking Claude to run your automations.", source: "help.manychat.com/en/articles/17741930-claude-integration" },
    { text: "Automated DMs are only half the job. The post people comment on still has to be made, scheduled and measured." },
  ],
  answers: [
    { text: `The first ${AUTOMATION_PRICES.freePeople} people each month are free, with no card. The follow check, the email question and the number of automations are not held back for a paid plan.`, source: BILLING },
    { text: `After that you pay by the person: ${automationPriceText().replace(/^.*?free, then /, "")}. A monthly limit you set stops it running past what you expect.`, source: BILLING },
    { text: "Claude, ChatGPT or another AI agent sets it up for you. Say \"DM anyone who comments GUIDE on my latest post, and ask for their email first\", and ask later how many people replied. [How automations work](/docs/automations)." },
    { text: `The same agent schedules the post, publishes it to ${OUR_NETWORKS}, and reads how it did.` },
  ],
  priceColumn: "Paid plans",
  priceCaption: `Prices in USD unless a row says otherwise, billed monthly unless it says yearly. Checked on ${CHECKED}.`,
  alternatives: [
    {
      name: "Post Social",
      bestFor: "Posts, comments and DMs run by your AI agent",
      price: { text: `${forPeople(1000)} for 1,000 people a month. No plan to choose.`, source: BILLING },
      free: { text: `${AUTOMATION_PRICES.freePeople} people a month and your first ${FREE_ACCOUNTS} accounts.`, source: OURS },
      about: [
        { text: "An automation starts when someone comments a keyword, sends you one in a DM, replies to your story or mentions you in theirs. It can check that they follow you on Instagram, ask for their email and then send your links. It works on Instagram and Facebook Pages, and on Threads it replies under the comment.", source: AUTOMATIONS },
        { text: "Collected emails go to beehiiv or Mailchimp, or download as a file. The follow check and the email question are part of the free tier." },
        { text: `Because it is also a scheduler, the post, the comments under it and the DMs that follow are in one place. Your AI agent can write the caption, schedule it on ${OUR_NETWORKS}, set up the automation and tell you what came of it. Automations are set up in a form or by asking, not in a flow editor.` },
      ],
    },
    {
      name: "LinkDM",
      bestFor: "The most free DMs on one Instagram account",
      price: { text: "$19/month on Pro: 3 accounts and 25,000 DMs", source: "www.linkdm.com/pricing" },
      free: { text: "1 Instagram account and 1,000 DMs a month.", source: "www.linkdm.com/pricing" },
      about: [{ text: "LinkDM does one thing, on Instagram and Facebook. The free plan links unlimited posts and covers story replies. Replying under the comment, collecting leads and removing LinkDM's branding start on Pro.", source: "www.linkdm.com/pricing" }],
    },
    {
      name: "CreatorFlow",
      bestFor: "A flat price on Instagram",
      price: { text: "$15/month on Pro: 2 accounts, 5,000 DMs each", source: "creatorflow.so/pricing" },
      free: { text: "1 Instagram account and 500 DMs a month.", source: "creatorflow.so/pricing" },
      about: [{ text: "Your price stays the same as your list grows, and extra DMs are sold in packs that don't expire. Asking for an email or a follow before sending the link starts on Pro.", source: "creatorflow.so/pricing" }],
    },
    {
      name: "Zernio",
      bestFor: "Developers who want automations in an API",
      price: { text: "$2 for each 1,000 automation runs past the free ones", source: "zernio.com/pricing" },
      free: { text: "2 accounts and 2,000 automation runs a month.", source: "zernio.com/pricing" },
      about: [{ text: "Zernio's comment-to-DM runs on Instagram and Facebook and is created with an API call. The free allowance is large, and it suits people comfortable with code.", source: "zernio.com/comment-to-dm" }],
    },
    {
      name: "Inrō",
      bestFor: "Selling on Instagram with a contact list",
      price: { text: "From €12.99/month on Pro, for 500 active contacts", source: "www.inro.social/pricing" },
      free: { text: "100 active contacts, 3 automations and 3 campaigns a month.", source: "www.inro.social/pricing" },
      about: [{ text: "Inrō keeps every contact in a small CRM and sends DM campaigns to them. An AI agent can answer for you. Integrations, the API and an MCP server for Claude and ChatGPT come with Pro.", source: "www.inro.social/pricing" }],
    },
    {
      name: "Chatfuel",
      bestFor: "Customer service on WhatsApp",
      price: { text: "$18/month billed yearly, with $20 of AI usage", source: "chatfuel.com/pricing" },
      free: { text: "A free trial.", source: "chatfuel.com/pricing" },
      about: [{ text: "Chatfuel is a chatbot for businesses. It answers questions, qualifies leads and books meetings on WhatsApp, Instagram, Facebook and TikTok. AI replies are metered, so the bill depends on how much people write.", source: "chatfuel.com/pricing" }],
    },
    {
      name: "Blotato",
      bestFor: "Making AI videos and answering DMs together",
      price: { text: "$29/month on Solo: 3,000 active contacts", source: "www.blotato.com/pricing" },
      free: { text: "A 7-day trial.", source: "www.blotato.com/pricing" },
      about: [{ text: "Blotato is a scheduler with AI image and video generation, and DM automations on two accounts in the Solo plan. If that is close to what you want, there is a list of [Blotato alternatives](/alternatives/blotato).", source: "www.blotato.com/pricing" }],
    },
  ],
  move: [
    "In ManyChat, note the keywords you use, the DM each one sends and the post it belongs to.",
    "Sign up for Post Social and connect the same Instagram account or Facebook Page. Instagram needs a Business or Creator account.",
    "Add Post Social to [Claude](/connect/claude-instagram) or [ChatGPT](/connect/chatgpt-instagram), or open Inbox, then Automations.",
    "Turn the ManyChat automation off before you turn the new one on, so nobody gets two DMs.",
    "Comment your keyword from another account and check that the DM arrives.",
  ],
  stay: [
    { text: "Stay with ManyChat if you talk to people on WhatsApp, SMS, Telegram or TikTok DMs, or if your flows branch into long conversations. Post Social's automations run on Instagram, Facebook Pages and Threads, and follow a fixed set of steps.", source: GUIDE },
    { text: "If all you need is a link sent to commenters on one Instagram account, LinkDM's free plan covers more people than Post Social's." },
  ],
  questions: [
    { q: "Is ManyChat free?", a: "There is a free plan. It covers 25 active contacts a month, four live automations and two channels. Paid plans start at $17 a month for 250 active contacts." },
    { q: "How much does ManyChat cost?", a: `Billed monthly, ${MANYCHAT_PLANS.slice(1).map(({ name, price, contacts }) => `${name} is $${price} for ${people(contacts)} active contacts`).join(", ")}. Paying yearly costs less, and contacts past the allowance are charged extra.` },
    { q: "Is there a free ManyChat alternative?", a: `Yes, several. Post Social covers ${AUTOMATION_PRICES.freePeople} people a month on two accounts, with the follow check and email question included. LinkDM's free plan sends up to 1,000 DMs a month and CreatorFlow's sends 500, each on one Instagram account.` },
    { q: "Can I get banned for using automatic DMs?", a: "Tools that use Meta's official API follow its rules: one DM for a comment, within 7 days, and more only after the person taps or replies. Post Social works this way and never asks for your Instagram password. Avoid tools that do." },
    { q: "Can Claude or ChatGPT set up the automation for me?", a: "With Post Social, yes. Connect it once, then say which post, which keyword and what to send. The agent can also list the people who replied and the emails they gave." },
  ],
};
