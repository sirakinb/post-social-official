// Post Social's own admins, by sign-in email (the website's ADMIN_EMAILS setting). This only
// decides whether to show a link to an admin page: the server checks again, with its own
// copy of the setting, before it answers anything.
export function isAdmin(email: string | null | undefined, admins = process.env.ADMIN_EMAILS ?? "") {
  if (!email) return false;
  return admins.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean).includes(email.trim().toLowerCase());
}
