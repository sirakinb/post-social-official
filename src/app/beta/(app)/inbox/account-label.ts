const NAMES: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", threads: "Threads", linkedin: "LinkedIn", youtube: "YouTube" };

// Platforms with no DMs for apps: there an automation only replies under the comment.
// (YouTube has no automations at all: it asks that a person sends each reply.)
export const REPLY_ONLY_PLATFORMS = ["threads"];

type Named = { platform?: string | null; handle: string | null; display_name: string };

// "@handle", or the account's name. A Facebook Page goes by its name: it has no @handle (its
// saved handle is the Page's name). A YouTube channel connected before its handle is known is
// saved as "youtube": its name shows instead.
export const accountName = (account: Named) =>
  account.handle && account.platform !== "facebook" && account.handle !== account.platform ? `@${account.handle}` : account.display_name;

// "@handle · Instagram": which account, and on which platform, for the inbox's lists.
export function accountLabel(account: Named) {
  const platform = account.platform ? NAMES[account.platform] : null;
  return platform ? `${accountName(account)} · ${platform}` : accountName(account);
}
