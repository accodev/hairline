# AGENTS.md

## Feature parity: the first rule

Hairline does the same in every agent it supports: Claude Code (`claude/`) and Pi (`pi/`). A change to what the line shows or does lands in all of them in the same PR, with tests in each. A PR that changes one agent alone does not merge. A host that cannot do a feature at all, such as Pi with no transcript render hook, is the only exception, and the PR names the missing host API. The parity rule does not cover the Codex CLI provider (`codex/`): it supports a smaller set of features, listed in `README.md` under Codex CLI.

The Claude desktop app never asks for `PromptHint`, so hairline draws there in `AbovePrompt`. `drawLine` serves both; `monospace` restyles hairline's text for the app.

## Names

One name for each area of the line, the same in code, comments, tests, PRs and talk, in both agents.

| Name | The area |
|---|---|
| context bar | the bar across the terminal: the context fill, its percent where the fill ends, the auto-compact mark |
| workspace | the repository, the worktree and the branch, left on the row under the bar |
| activity | what Claude is doing: thinking, writing, a tool. scan shows it on the bar, middle in the row |
| scan | the layout where a light runs along the context bar while Claude works |
| middle | the layout where the activity sits in words in the middle of the row |
| limits | 5h and 7d on the right of the row, and the extra usage spend from 95% of a window |
| model | the model, the effort and the session ID after the limits |
| ledger | the rows a click on the limits opens: cost, tokens, turns, limits |
| token split | `in / out / read / write` in the ledger |
| picker | the rows a click on the model or the effort opens |

## Check

```sh
claude plugin validate .
claude plugin test .
```

CI runs both on the Claude Code build in `.github/tools/test/package.json` (2.1.312, Node 22). `main` requires the `check` status. Raise the pin only on purpose, because the mod API can change between releases: edit the version, then run `npm install --package-lock-only` in that folder. The same folder pins Pi for the e2e tests. `.github/tools/release` pins the build `publish.yml` tags with. CI installs each set with `npm ci` into `$RUNNER_TEMP`, outside the checkout, because `claude plugin validate` stops at 4096 files.

## Hooks

- `.claude-plugin/plugin.json` names `claude/hooks.json` in `hooks`: Claude Code reads `hooks/` only when the manifest names no path. `claude/hooks.json` loads `claude/register.tsx` only. `claude/readout.tsx`, `claude/graph.tsx`, `claude/bar.tsx`, `claude/spinner.tsx` and `claude/chip.tsx` are Client modules. Keep them out of `hooks.json`.
- The desktop app draws a `Button` as a native control in its own font. `chip.tsx` stands in for one there and posts clicks to `ui.message`.
- Register each event once, or each time with its own matcher. A second `on` of the same event without one throws.
- Spell `on`, `$`, `$.env` and `$.state` literally. Pass `$` only to module-level functions.
- No `import()`, `require`, Node or DOM. Use `$.process`, `$.http`, `$.store` and `$.clock`.
- `/reload-plugins` resets module state without `session.start`, so the first render calls `load($)`.
- Animate in Client modules. Hint-line redraws stop at 30 a second. A Client's `surface.every` timer fires at most about 30 times a second too (measured on 2.1.341), so `frameMs` never asks for more: each tick moves an animation one frame, and a missed tick slows it down. A Client module has no `Date`.
- Colors come from `ansi256(n)` with n below 16 on the terminal, or theme keys elsewhere. Never hex, except the context bar on the terminal: the terminal paints every dim cell one flat gray and 16 slots have no fade, so the bar draws in the fixed colors of the approved mockup (`TERMINAL_PALETTE` ramp, marker, barTrack and scan in `claude/register.tsx`, `BAR` in `pi/line.ts`). Keep the two in step.

## Pi

- `pi/index.ts` is the Pi extension, loaded through `pi.extensions` in `package.json`. It replaces Pi's footer with `ctx.ui.setFooter`.
- `pi/line.ts` draws the footer as text with SGR codes for the 16 palette slots. `pi/anim.ts` ports `readout.tsx` and `graph.tsx`. Both run under `node --test` without the Pi host.
- A change to the line in `claude/` needs the same change in `pi/`, in the same PR. See Feature parity.
- Pi tests live in `pi/tests.ts`. A `*.test.ts` name would make `claude plugin test` run them with the Claude Code test kit. Parsers of text from other programs (`refreshRateOf`, `modelLabel`, `readUsageLimits`, `readExtraBody`) also get fast-check property tests there. Add a dev dependency to `package.json` by hand: `npm install` reformats the file.
- Check with `npm ci`, `npm run typecheck:pi` and `npm run test:pi`. CI runs them after the Claude Code steps, and the `pi-node24` job runs them on Node 24, the version the publish npm job uses. Check the Codex provider with `npm run test:codex`.
- Bump `version` in `package.json` on a behavior change of the Pi extension.

## E2E

`tests/e2e/claude.spec.ts` (Claude Code) and `tests/e2e/pi.spec.ts` (Pi) drive real sessions in a pseudo-terminal (`@lydell/node-pty`, read into `@xterm/headless`) and check the context bar, the workspace, the token total and the model, before and after one turn. `tests/e2e/codex.spec.ts` drives a real Codex session and checks its footer; it needs `codex` on `PATH`, in the version `.github/workflows/e2e.yml` installs. `tests/e2e/kit.ts` serves a fake Anthropic Messages API, so no API key is needed. `tests/e2e/line.ts` holds the checks both share. The `.spec.ts` names keep `claude plugin test` off them. Run from the repo root, after `npm ci`:

```sh
npm run e2e:claude
npm run e2e:codex
npm run e2e:pi
```

Screens land in `tests/e2e/out/`. The `e2e` workflow runs all three on Linux for changes to `claude/`, `pi/`, `codex/`, `tests/e2e/` or the npm packages, with the Claude Code and Pi builds in `.github/tools/test`.

## Types

`.claude-plugin/types` is generated by `claude --plugin-dir .` and gitignored. Do not edit or commit it.

## Ship

- Conventional Commits. One PR per change, CI green, rebase merge. The `main` ruleset asks for 2 approvals; a repo admin merges with `gh pr merge --rebase --admin`, which works only through a PR.
- Size each PR as a release and bump `version` in `plugin.json` and `package.json` in the same PR:
  - MAJOR: a breaking change, marked `!` in the type. Examples: a removed or renamed setting or key, a changed command, a raised `engines` or Pi peer range.
  - MINOR: `feat`, something users can see or do that is new.
  - PATCH: `fix` or `perf`.
  - No bump: `docs`, `ci`, `test`, `chore` or `refactor` with no change users see.
- Bump `package.json` with sed, plus the two `version` lines of `package-lock.json`: `npm version` reformats inline arrays.
- The merge of a PR that raises the version runs `publish.yml`: it tags `hairline--v<version>` with `claude plugin tag --push`, creates the GitHub release and stages the version on npm. A maintainer approves the stage with 2FA on npmjs.com. Do not tag or release by hand.
- Workflows pin each action to a commit SHA with the version in a comment, and give write permissions per job. Dependabot updates the pins and the npm packages; it leaves `.github/tools` alone. `scorecard.yml` publishes the OpenSSF Scorecard behind the README badge, and `codeql.yml` scans the TypeScript and the workflows.
- Comments say why, never what.
- README images come from `tests/screenshots.test.ts`, drawn by `scripts/screenshots.ts` with `node --experimental-strip-types`. The `screenshots` workflow renders them on `main` and pushes them to the `screenshots` branch.
- Keep each file's line endings. Source files and `plugin.json` are CRLF. Other JSON and YAML files are LF.
