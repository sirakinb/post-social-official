# postsocial

Post, schedule and track social posts on Instagram, Facebook Pages, Threads, TikTok,
YouTube, LinkedIn, Bluesky and X from your terminal or AI agent, with
[Post Social](https://www.postsocial.xyz). It also reads analytics, answers comments and
DMs and sets up comment-to-DM automations. Needs Node.js 20 or newer.

```sh
npx postsocial login                        # sign in through your browser
npx postsocial list-social-accounts --pretty
npx postsocial upload --file ./launch.mp4      # prints the media id when it's ready
npx postsocial create-post --caption "We're live!" \
  --media-ids <media id> \
  --destinations '[{"account_id":"<id>","options":{"media_type":"reel"}}]' \
  --scheduled-at 2027-01-15T15:00:00Z
npx postsocial help                         # every command
npx postsocial create-post --help           # every option for one command
```

- **JSON in, JSON out.** Results print as JSON on stdout (`--pretty` to read them);
  errors print as JSON on stderr with exit code 1. Built for AI agents and scripts.
- **The same commands as the Post Social MCP tools,** read from the server, so the CLI
  never falls behind.
- **Servers and CI:** `--key ps_live_...` or `POSTSOCIAL_API_KEY`. Test keys
  (`ps_test_...`) can't publish, message anyone or change automations.
- **Big files:** `upload` sends files straight to storage in parts, up to 20 GB with a card on file. It prints the media id as it starts; if the upload stops, carry on with `--resume <media id>` and only the missing parts are sent.

Docs: https://www.postsocial.xyz/docs/cli

## License

MIT. See [LICENSE](LICENSE). The license covers this command-line tool, not the Post Social
service. Use of the service is under the [terms of service](https://www.postsocial.xyz/terms).
