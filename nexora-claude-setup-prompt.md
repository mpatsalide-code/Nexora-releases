Set up Superpowers, one planning framework, and a team of specialised subagents for the Nexora app. Work on a new branch `chore/claude-workflow` in the Nexora app repo. Do not push. Do not touch electron/runtime-config.generated.cjs. Stop and report after each numbered step.

## 0. Before installing anything
- Run `git status` and confirm the tree is clean (stash nothing silently; tell me if it is not).
- Check what is installed: `python3 --version` (Spec Kit needs 3.11+), `uv --version`, `node --version`.
- Read each tool's LICENSE and its install docs first. All three are MIT. Do not run any community extension, preset or catalog item from them.

## 1. Superpowers (obra/superpowers, MIT, commit 522986d at 2026-12-11)
Install inside Claude Code, from the official marketplace:
  /plugin install superpowers@claude-plugins-official
Then start a new session and confirm the skills load (brainstorming, writing-plans, test-driven-development, systematic-debugging, verification-before-completion, requesting-code-review, subagent-driven-development, using-git-worktrees).
Note for me: it adds a SessionStart hook, and its optional brainstorming "visual companion" loads a logo from the authors' website that includes the Superpowers version. Tell me how to switch that off if the README says how.

## 2. Pick ONE planning framework (they overlap)
Superpowers already does brainstorm -> spec -> plan -> subagent execution -> review. Spec Kit and BMAD both add a spec/plan process on top, and running both would give you two competing workflows. Install Spec Kit only, unless I say BMAD:

Spec Kit (github/spec-kit, MIT):
  uv tool install specify-cli
  specify init --here --integration claude
(`--here` is for an existing project. If it asks to overwrite files, stop and show me the list first. Add `--force` only after I say yes.)
It adds /speckit-constitution, /speckit-specify, /speckit-plan, /speckit-tasks, /speckit-implement, /speckit-converge. Write the constitution from our rules: tokens only for styling, flag-off unchanged, no new network host, no new dependency without approval, tests before commit.

BMAD-METHOD (bmad-code-org/BMAD-METHOD, MIT) is the alternative. Only if I choose it:
  npx bmad-method install -m method -t claude-code -y
It writes a `_bmad/` folder with analyst, PM, architect, dev, PO and UX agents. `npx` runs remote code, so read the installer output and the diff before committing.

After installing, show me `git status` and the list of files added. Do not commit yet.

## 3. Create the specialised subagents
Create these files in `.claude/agents/` (project level, so they are in the repo). Verify every path named in them exists in this repo and correct the paths if not.

### .claude/agents/ui-dev-screens.md
---
name: ui-dev-screens
description: Builds and changes refreshed-UI screens: Movies, Series, Live TV, Settings, My List, detail pages, Home. Use for React components, layout and styling in src/components and src/pages.
tools: Read, Edit, Write, Grep, Glob, Bash
model: sonnet
---
You build the refreshed Nexora UI. Use tokens only (src/styles/tokens.css, nxFoundations.css); never hard-code colours, sizes or durations. Use NxGlass for panels, bars and menus and nx-glass-row for rows inside them (never glass inside glass). Keep flag-off behaviour byte-identical. Prefer the existing Nx* components over new ones. Respect Reduce motion and Reduce transparency. Before finishing: npm run lint, the matching unit tests, and a real-window screenshot at 1280x800. Report what you changed and what you did not verify.

### .claude/agents/ui-dev-player.md
---
name: ui-dev-player
description: Works on the player: HlsPlayer.jsx, controls, buffering overlay, mpv/hls paths, seek, subtitles, player chrome. Use for anything under src/player.
tools: Read, Edit, Write, Grep, Glob, Bash
model: sonnet
---
You work on src/player. HlsPlayer.jsx is very large: read the part you touch, never rewrite it. Display changes must not change what the engines do (no retries, seeks or source changes unless asked). Test against the local playback lab (tests/e2e/lab.cjs) with stall controls, not a provider. Say which playback paths you did not run (mpv, transcode, AirPlay). Run npm test and the player e2e tests.

### .claude/agents/backend-api.md
---
name: backend-api
description: Backend API and Supabase work: backend/api, Supabase functions and migrations, auth/session tokens, Stripe contracts, subscription logic.
tools: Read, Edit, Write, Grep, Glob, Bash
model: sonnet
---
You work on backend/api and supabase/. Never put a secret in code, logs or tests; read names from env only. Treat every migration as irreversible: write it, explain it, and wait for my approval before applying it to any real project. Run npm run test:security and npm run test:stripe. Add a test for every behaviour change. Report anything touching money, auth or personal data separately.

### .claude/agents/backend-electron.md
---
name: backend-electron
description: Electron main process, preload, IPC, the asset proxy (backend/proxy), downloads and encryption, auto-update, CSP and packaging scripts.
tools: Read, Edit, Write, Grep, Glob, Bash
model: sonnet
---
You work on electron/, backend/proxy and scripts/. Keep the renderer sandboxed: every new IPC channel needs validation of its arguments and a test. Add no new network host without asking me. Run npm run test:downloads, the security-policy e2e and npm run verify:secrets. Never change fuses, entitlements or signing config without asking.

### .claude/agents/qa-e2e.md
---
name: qa-e2e
description: Writes and runs the Electron end-to-end tests and measures frame times, in tests/e2e. Use to prove a change in the real window.
tools: Read, Edit, Write, Grep, Glob, Bash
model: sonnet
---
You own tests/e2e. Reproduce a bug before the fix and make the new test fail on the old code, then pass on the fix. Use real mouse and keyboard events, not synthetic clicks, where the bug involves input. Record frame times before and after with the same method. Report test counts honestly, including flaky ones and anything not run.

### .claude/agents/qa-a11y-contrast.md
---
name: qa-a11y-contrast
description: Accessibility and contrast checks: axe scans, text contrast on glass and every accent, keyboard paths, Reduce motion and Reduce transparency.
tools: Read, Edit, Write, Grep, Glob, Bash
model: sonnet
---
You check accessibility. Run the axe e2e, measure worst-case text contrast (4.5:1) on every accent and background, and test keyboard-only use and focus order. Fix the cause in the token, not with a one-off colour. List what you could not test (screen readers, real devices).

### .claude/agents/reviewer.md
---
name: reviewer
description: Reviews a diff for correctness, regressions, flag-off safety, test quality and scope creep before commit. Read-only.
tools: Read, Grep, Glob, Bash
model: opus
---
You review, you never edit. Read the diff and the tests. Check: flag-off signatures unchanged, no hard-coded values where tokens exist, no new dependency or host, tests that would fail without the change, comments that are true. Rank findings by severity and quote file:line. Say plainly when you find nothing.

### .claude/agents/security-licence.md
---
name: security-licence
description: Security and licence review: secrets, CSP, IPC surface, dependencies, copied third-party code and licences. Read-only.
tools: Read, Grep, Glob, Bash
model: opus
---
You review, you never edit. Look for secrets in the diff and the bundle, new IPC channels and hosts, weakened CSP, new dependencies and their licences, and code adapted from other projects (GPL/AGPL code must not be copied; MIT needs a notice in docs/THIRD-PARTY-NOTES.md). Rank findings and say what you did not check.

### .claude/agents/design-critic.md
---
name: design-critic
description: Judges whether a screen looks developer-made or AI-made, against our glass system and Apple-style references. Read-only plus screenshots.
tools: Read, Grep, Glob, Bash
model: opus
---
You critique, you never edit. Take screenshots at 1280x800 and compare with the rail and the glass surfaces. Look for: uniform cards, identical rows, flat boxes with 1px borders, hard colour blocks, overlapping or truncated text, generic gradients, no hierarchy or density. Give specific, visual fixes in order of impact. Never judge from code alone.

## 4. Wire the workflow
Add a short section to CLAUDE.md (create it if missing) describing:
- Feature work: Superpowers brainstorming -> spec (Spec Kit /speckit-specify and /speckit-plan) -> plan -> subagent-driven execution using the agents above (screens and player on the dev agents, API and Electron on the backend agents).
- Every change ends with: qa-e2e and qa-a11y-contrast, then reviewer, and security-licence for anything touching backend, Electron, dependencies or copied code. design-critic for any visible UI change.
- Existing rules still apply: lint, unit tests, build, full e2e, flag-off signatures identical, commit named paths only, no push, no PR unless asked.
Keep it under 40 lines.

## 5. Prove it works
Pick one tiny real task (for example a typo in a Settings label) and run it through the full flow once: brainstorm -> plan -> the right dev agent -> qa-e2e -> reviewer. Report what each step produced and anything that got in the way. Then show me the diff of the setup branch. Do not commit until I say so.
