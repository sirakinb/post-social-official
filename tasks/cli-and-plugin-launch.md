# To do: make the CLI public (bookmarked 2026-10-04; the Claude plugin went public 2026-12-01)

The `postsocial` CLI (`cli/`) is built and tested on dev. These steps make it available to
everyone. Do them close to launch, once `www.postsocial.xyz` is ready for new users. The
Claude plugin is already public (see below).

## CLI on npm (`npx postsocial`)

1. **Choose a license.** Done 2026-12-07: MIT, in `cli/package.json` and `cli/LICENSE`. The
   rest of this repository stays all rights reserved (see the README's License section).
2. **npm account.** Create or sign in to an npm account (ideally an organization like
   `postsocial`), with two-factor sign-in on. In Terminal: `npm login`.
3. **Publish.** `cli/build.sh`, then `cd cli && npm publish`. The name `postsocial` was
   free on 2026-10-04.
4. **Check.** On another computer or a clean folder: `npx postsocial help`, then
   `npx postsocial login`.
5. Later releases: bump the version in `cli/package.json` and `cli/src/main.ts`, build,
   publish.

## Claude plugin (done 2026-12-01)

The plugin lives in its own public repo,
https://github.com/sirakinb/post-social-claude-plugin (MIT), and was submitted to Claude's
plugin directory on 2026-12-01. The copy that used to sit in `integrations/claude-code/`
was removed from this repo. Install lines: `/plugin marketplace add
sirakinb/post-social-claude-plugin`, then `/plugin install post-social@post-social`.

## Optional, after launch

- Submit Post Social to directories: the Claude connector directory, the ChatGPT apps
  directory, and MCP registries (these are the "Phase 2 after launch" listings in the PRD).
