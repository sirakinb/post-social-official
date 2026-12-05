# Rewardful setup

Rewardful runs the affiliate program (20% recurring commission for 24 months, set in the Rewardful campaign). The script is in `src/components/rewardful.tsx` and loaded from the root layout.

## Where it runs

- Runs on: the public site (landing, `/pricing`, `/affiliates`, `/docs`, `/changelog`, `/privacy`, `/terms`, `/data-deletion`), `/beta/login`, `/beta/signup` and `/beta/billing`.
- Does not load on the rest of the signed-in app (`/beta/...`), `/oauth/...` or `/tiktok-media/...`.
- Loads in every environment (live site, previews, staging), unlike DataFast, so referrals can be tested before release. The key (`a0dcca`) is Rewardful's public one.
- The content policy in `next.config.ts` allows `https://r.wdfl.co` for the script and `https://api.getrewardful.com` for the referral click. Rewardful's docs don't list domains; both come from reading `rw.js` itself. If a "Refused to…" message shows up in the browser console, the script needs another entry.

## What it does

- A visitor who arrives through an affiliate's link gets a Rewardful cookie. The script adds a hidden `referral` field (a UUID) to every form marked `data-rewardful`, which is the Add card form on `/beta/billing`.
- `addCard` in `src/app/beta/(app)/billing/actions.ts` sends that value on. `startCheckout` in `backend/lib/billing.ts` puts it in the Checkout Session's `client_reference_id`, which is how Rewardful credits the signup. Values that aren't a UUID are dropped, and with no referral the field holds the workspace id as before, because Stripe rejects a blank one.
- The referral is also saved at sign-up, because the card is often added later, on another device, or after the browser has dropped the cookie (Safari limits how long a cookie set by a script lasts). The first time a new person opens the app, `loadViewer` in `src/lib/beta/workspace.ts` reads Rewardful's cookie on the server (`src/lib/affiliate-referral.ts`) and sends the referral with `provision_workspace`. `saveReferral` in `backend/lib/signup.ts` keeps it in `workspace_billing.affiliate_referral`: only for a workspace that person created in the last 10 minutes, and never over one already saved.
- At checkout, the referral this browser holds wins (the form field, or the cookie when the script hasn't filled the field yet). With none, `startCheckout` sends the one saved at sign-up.
- Not covered: someone who clicks the link on one device and signs up on another (we never see the link; affiliate promo codes in Rewardful cover that), and a card added after the campaign's cookie window. Rewardful's docs say attributions after the window aren't credited, and don't say whether a saved referral sent later still counts.
- The workspace id is read from the session's `metadata.workspace_id` (also set on the subscription). `confirmCheckout` falls back to `client_reference_id` only for checkouts started before this change.
- Rewardful reads payments from Stripe after the fact. It is not in the payment path.

## Rewardful dashboard (not in code)

- Campaign "Friends of Post Social": 20% of every payment, maximum commission period 24 months (set 2026-10-26; it was blank, which pays forever), commissions due after 30 days, 60-day cookie, first-touch attribution. Stripe connected with read-write access.
- Anyone can join. Rewardful's setup was finished on 2026-10-26 (install confirmed), which turned on the sign-up page https://post-social.getrewardful.com/signup. Both buttons on `/affiliates` link there. The Starter plan has no approval step, so Aki removes affiliates from Rewardful if needed.
- The API secret is not used by the site. Keep it out of files and chat.

## Checking it works

- Open the site with an affiliate link (`?via=<token>` or the campaign's link format), then in the browser console `Rewardful.referral` should show a UUID, and the Add card form should have a hidden `referral` input.
- Start a checkout in the dev or staging app, then read the Checkout Session in Stripe: `client_reference_id` is the referral and `metadata.workspace_id` is the workspace.
- For the saved referral: sign up through an affiliate link, then start the checkout in another browser (or a private window) signed in as the same person. `client_reference_id` should still be the referral.
- Unconfirmed: Rewardful's server-side guide only shows one-time payments (`customer_creation: always`) and says nothing about subscription-mode Checkout or existing Stripe customers. Subscription-mode Checkout always creates a customer, but a full referred checkout (with commission showing in Rewardful) needs one real test before the program is announced.
