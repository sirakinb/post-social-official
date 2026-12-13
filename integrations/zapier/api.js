// Where Post Social's API lives. POSTSOCIAL_API_URL points a private version of the app at dev
// (set with `zapier env:set`); left unset, it is production.
const API_URL = (process.env.POSTSOCIAL_API_URL || "https://www.postsocial.xyz/api/v1").replace(/\/+$/, "");

// A lead as a Zap sees it: flat fields, so each one can be picked in a later step.
// `lead` is what Post Social sends a webhook and lists at /leads (event lead.created).
const flatten = (lead) => ({
  id: lead.id,
  created_at: lead.created_at,
  email: lead.lead?.email ?? null,
  username: lead.lead?.username ?? null,
  name: lead.lead?.name ?? null,
  platform: lead.lead?.platform ?? null,
  automation_id: lead.automation?.id ?? null,
  automation_name: lead.automation?.name ?? null,
  keywords: (lead.automation?.keywords ?? []).join(", "),
  account_handle: lead.account?.handle ?? null,
  comment_text: lead.comment?.text ?? null,
  post_id: lead.comment?.platform_post_id ?? null,
  test: Boolean(lead.test),
});

module.exports = { API_URL, flatten };
