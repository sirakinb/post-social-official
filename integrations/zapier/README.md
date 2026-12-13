# Post Social on Zapier

A Zapier app with one trigger, **New Lead**: it fires when a comment-to-DM automation collects
someone's email, so a Zap can add that person to any tool Zapier reaches.

- **Sign-in:** a Post Social API key (the API page in Post Social), sent as a Bearer token and
  checked with `GET /v1/me`.
- **New Lead:** turning a Zap on adds a webhook in Post Social that receives every automation's
  leads (`POST /v1/integrations/webhooks` with `all_automations: true`); turning it off removes
  it. The Zap's test step reads recent leads from `GET /v1/leads`. An optional Automation
  dropdown keeps only one automation's leads.

## Working on it

```
npm install
npm test                                  # runs the app against a stand-in API on this machine
npx zapier-platform validate --without-style   # Zapier's structural rules, no login needed
```

## Publishing (needs a Zapier account; ask the owner first)

```
npx zapier-platform login
npx zapier-platform register "Post Social"     # once: creates the app under that account
npx zapier-platform push                       # uploads this version, private to the account
npx zapier-platform users:add someone@example.com 1.0.0   # invite a person to the private app
```

To point a private version at dev: `npx zapier-platform env:set 1.0.0 POSTSOCIAL_API_URL=<dev API address>/v1`.
A public listing is a separate step in Zapier's developer platform, reviewed by Zapier.
