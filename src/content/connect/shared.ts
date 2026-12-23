import { AUTOMATION_PRICES, FREE_ACCOUNTS } from "@/lib/pricing";

// Steps and answers the guides share. The app steps match /docs/connect and the Connect your AI
// page: change all three together.
export const SIGN_UP = "A Post Social account. It is free to start and needs no card.";
export const CLAUDE_STEP = {
  title: "Add Post Social to Claude",
  text: "Open [claude.ai/customize/connectors](https://claude.ai/customize/connectors), or Customize, then Connectors in the desktop app. Search for Post Social and choose Connect to Claude, or Add. Claude opens Post Social: sign in and press Allow. On a Team or Enterprise plan, an owner adds it for the organization first.",
};
export const CHATGPT_STEP = {
  title: "Add Post Social to ChatGPT",
  text: "Open [chatgpt.com/plugins](https://chatgpt.com/plugins), or choose Plugins in the sidebar. Search for Post Social, install it, and choose Connect if ChatGPT asks. Sign in to Post Social and press Allow, then start a new chat. In a work or school workspace, an admin may have to allow it first.",
};
export const UPLOAD = "Take a file you drop into the chat. Give a public link to it instead, or ask for an upload link and drop the file there.";
export const CONTROL = [
  "Nothing is published unless you say when. Without a time, a post is saved as a draft.",
  "When you connect the app you choose its access: read and post, or read only.",
  "Everything it does is listed in Post Social under its name, and you can disconnect it there at any time.",
];
export const ACCOUNTS_COST = `Your first ${FREE_ACCOUNTS} connected accounts are free, with no limit on scheduled posts. After that it is $5 a month for each account, and less from the eleventh.`;
export const AUTOMATION_COST = `Automated DMs are free for the first ${AUTOMATION_PRICES.freePeople} people each month.`;
