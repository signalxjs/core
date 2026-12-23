# Ecosystem release runbook

**Point an agent at this file to roll a core release out across every sigx repo.**

Releasing core is step one of about thirty. Twelve other repos pin core packages,
several pin *each other*, and they only work if they are aligned and released in
dependency order. This file is the procedure; [`ecosystem.json`](ecosystem.json) is
the data it runs on. Neither is optional folklore — `pnpm verify:ecosystem` fails
CI when the manifest stops matching reality.

> **Prerequisite: done.** `ECOSYSTEM_DISPATCH_TOKEN` is set on this repo and
> verified live — all twelve consumers reachable, dispatch accepted, and
> `core-sync.yml` confirmed green end to end on `router`, `store` and `i18n`.
> Setup and troubleshooting:
> [MAINTAINERS.md → Notifying consumer repos](MAINTAINERS.md#notifying-consumer-repos).
>
> **Consumer-side machinery: live in all 12.** Every consumer carries
> `core-sync.yml`, `sync:core`, `verify:catalog` and a single-minor catalog on its
> default branch.

Both of those are point-in-time claims. Re-check them rather than trusting the
paragraph above — this prints one line per consumer, `MISSING` where the
machinery has not landed:

```sh
node -e "for (const c of require('./docs/ecosystem.json').consumers) console.log(c.repo)" |
  xargs -I{} sh -c 'printf "%-14s " {}; if gh api repos/signalxjs/{}/contents/.github/workflows/core-sync.yml >/dev/null 2>&1; then echo present; else echo MISSING; fi'
```

To rehearse the whole loop without cutting a release, dispatch an
already-published version and expect a green run that opens no PR:

```sh
gh api repos/signalxjs/router/dispatches \
  -f event_type=core-released -F 'client_payload[version]=0.12.0'
```

---

## 1. Why order matters

`@sigx/reactivity` keeps reactive state in **module-local variables**. Two physical
copies in one dependency graph silently split core's singletons — the topic
registry, the DI app-context token, `instanceof` identity — and reactivity stops
working with no error. Every consumer therefore pins core to a **single minor**
(`^X.Y.0` == `>=X.Y.0 <X.(Y+1).0`) through the `catalog:` block of its
`pnpm-workspace.yaml`, so pnpm hoists exactly one copy.

From 1.0 the copy belongs to the **app** (rfc-1.0 §3): a library declares the
core packages it needs as `peerDependencies` (`^X.0.0` — wide, because 1.0
promises additive minors) with a `devDependencies: "catalog:"` twin for its
own build and tests; only an app keeps `sigx` in `dependencies`. Core's own
packs ship that shape (signalxjs/core#633 phase 2), `sync:core` writes it for a
consumer's publishable packages, and `verify:catalog` asserts it.

A library that needs a later minor raises its own **floor**: `^X.Y.0` for that
core package, in that library only. It needs one when it uses an export added in
X.Y, or when its **built** `.d.ts` names a type added there, which TypeScript
does by itself for an inferred component type (`import("sigx").SlotContent`
since 1.1). With `^X.0.0` an app could install a core without that type. Find
these packages by building against the new core and searching `dist`, not by
reading the source. `sync:core` keeps a raised floor and `verify:catalog`
accepts it up to the catalog's minor.

The consequence for releases: while an ecosystem package on npm still declares
`^0.12.0` and a sibling has moved to `^0.13.0`, any app depending on both resolves
**two** copies. The window is real but it closes as each tier publishes — which is
why tiers are released in order and why a repo that does not publish holds
everything that consumes it (§6).

## 2. The tiers

Derived from every `packages/*/package.json` across the org, and enforced by
`scripts/check-ecosystem.mjs`: a repo's tier is strictly greater than the tier of
every repo publishing a package it consumes.

```
Tier 0   core                                        14 packages
─────────── barrier: all 14 live on npm ───────────
Tier 1   router · store · use · terminal · daisyui · monaco-editor · three · richtext      (core-only)
─────────── barrier: tier 1 live on npm ───────────
Tier 2   cli        ← @sigx/args, @sigx/terminal
         i18n       ← @sigx/store
         live-code  ← @sigx/daisyui, @sigx/monaco-editor, @sigx/router, @sigx/store
         ai         ← @sigx/richtext, @sigx/richtext-markdown   (examples-only; the packages peer core alone)
─────────── barrier: tier 2 live on npm ───────────
Tier 3   ssg        ← @sigx/router, @sigx/cli, @sigx/args
         zero       ← @sigx/cli, @sigx/args   (via @sigx/zero-kit)
─────────── barrier: tier 3 live on npm ───────────
Tier 4   mermaid    ← @sigx/router, @sigx/ssg
         lynx       ← @sigx/cli, @sigx/terminal, @sigx/richtext, @sigx/richtext-markdown, @sigx/zero, @sigx/zero-daisyui (exact prerelease pin)
```

Everything **within** a tier is independent — align and release them in parallel.
The barriers are per edge, not per tier: a repo waits only for the siblings it
consumes (§6 "Amber and failed hold edge-wise").
Regenerate this at any time rather than trusting the copy above:

```sh
node -e "const m=require('./docs/ecosystem.json');for(const t of [...new Set(m.consumers.map(c=>c.tier))].sort())console.log('tier '+t+': '+m.consumers.filter(c=>c.tier===t).map(c=>c.repo).join(' '))"
```

**Not in the rollout.** `signalxjs/devtools` pins core `^0.5.0`, sits at v0.0.1 and
has never been published — a rewrite, not a bump. `signalxjs/signalxjs.github.io`
is the docs agent's queue: file an issue there, never a PR from a source repo
(`AGENTS.md` → Documentation).

## 3. Before tier 1 — release core

Follow [MAINTAINERS.md → Releasing](MAINTAINERS.md#releasing). Then **verify the
publish actually happened** — tag runs have failed partially and silently before,
and npm versions are immutable, so a half-published tag is a bump-to-next-patch,
not a retry:

```sh
node -e "for (const p of require('./docs/ecosystem.json').corePackages) console.log(p)" \
  | xargs -I{} sh -c 'printf "%-24s %s\n" {} "$(npm view {} version)"'
```

All 14 must read the new version. Only then does tier 1 begin. (Registry reads lag a
publish by minutes; if one reads stale, re-check with `npm view <pkg> dist-tags
--prefer-online` before concluding anything — MAINTAINERS.md → "If something fails".)

### Pre-flight: what will downstream observe?

Before tier 1, read `CHANGELOG.md` (and `packages/*/CHANGELOG.md`) for every version
since the one the consumers are on, and **list every entry a consumer can observe** —
`Changed`, `Deprecated`, `Removed`, `Security`, and any `Fixed`/`Added` entry that
changes a return value, a type, a warning or a serialized shape for an input that
already worked. Hand the list to every repo in the rollout. Both 0.15.0 surprises
(store's `__proto__` revive contract, daisyui's widened `Define.Slot` return) were
documented in core and still discovered downstream by test failure. The orchestrator
does this in its Plan phase and puts the list in every repo agent's prompt.

## 4. Per repo — the procedure

Identical for every repo. `X.Y` is the new core minor (e.g. `0.13`).

```sh
# 0. SYNC THE LOCAL CHECKOUT FIRST. Not a formality — see the warning below.
cd <repo>/main
git fetch origin main
git rev-list --count HEAD..origin/main    # MUST print 0 before you continue
git pull --ff-only origin main

# 1. Branch. NEVER work on main. --from main matters: `pnpm wt new` branches from
#    the current HEAD, so running it inside another worktree drags that branch along.
pnpm wt new <N>-align-core-X.Y --from main
cd <repo>/branches/<N>-align-core-X.Y

# 2. Align the catalog — and, for every publishable package, the peer shape:
#    core deps move from dependencies to peerDependencies ^X.0.0 + a
#    devDependencies "catalog:" twin. Siblings are left alone.
pnpm sync:core X.Y

# 3. Install + prove it. pnpm asks the registry again by itself (it has no
#    --prefer-online), but npm can serve stale metadata for minutes after a
#    publish: if the version isn't found, wait and repeat.
pnpm install --no-frozen-lockfile
pnpm why -r @sigx/reactivity   # ONE version. The lockfile can keep an older core
                         # for a transitive peer; core then throws "Two copies"
pnpm verify:catalog      # no inline core deps; every catalog core entry is ^X.Y.0;
                         # every publishable package peers on core at ^X.0.0,
                         # or at a floor it raised itself (§1)
pnpm build
pnpm typecheck
pnpm test
```

> **Before the first core minor, check the scripts.** Repos adopted before core
> 1.0 have `sync-core.mjs` and `lib/core-deps.mjs` without the peer shape, and
> their publishable packages say `"@sigx/runtime-core": "catalog:"` in
> `peerDependencies`. That publishes the catalog's own range, so a sync to 1.1
> raises **every** library's floor to `^1.1.0`, and nothing reports it. Take
> the scripts from [`repo-template`](https://github.com/signalxjs/repo-template)
> first (merge them where a repo added its own checks, as lynx did; `grep peerRangeFor scripts/lib/core-deps.mjs` must find it), then run
> `sync:core`: it rewrites those peers to `^1.0.0`.

> **Step 0 is where the first live rollout went wrong.** These local checkouts drift
> — nothing routinely pulls them — and on the 0.13.0 run four of them were 2–10
> commits behind, predating the catalog rollout entirely. Four agents independently
> reported that `router`, `store`, `terminal` and `monaco-editor` had **no**
> `sync:core`, **no** `verify:catalog` and **no** `catalog:` block, with core pinned
> inline as far back as `^0.4.3`. Every one of those repos had carried the machinery
> on its default branch for days.
>
> A stale checkout and a repo that never had the feature look **identical** from
> inside the working copy, and the reports are confident and detailed either way.
> The tell is the version: if a repo appears to be pinned several minors back, doubt
> the checkout before you doubt the repo.
>
> If your working copy disagrees with what this runbook says should be there, re-sync
> it. Confirm against the remote rather than the disk:
>
> ```sh
> gh api repos/signalxjs/<repo>/contents/.github/workflows/core-sync.yml --jq .name
> ```

> **Adopt the `core-released` bot PR — do not open a duplicate.** Core's release fans a
> dispatch out and `core-sync.yml` opens a `chore: align with core X.Y` PR in every repo
> whose build passes on the new core. If one is open (`gh pr list`), branch from it
> instead of `main` — `git fetch origin <bot-branch>`, `pnpm wt new <name> --from
> origin/<bot-branch>` — and push back with `git push origin HEAD:<bot-branch>`. A bot
> PR gets **no CI run** until someone pushes to it.

Then **verify the way the repo can be verified** (§5), open the PR with Copilot as
reviewer, resolve every inline thread, and merge — the repo's own `AGENTS.md` flow:

- `--reviewer @copilot` fails in several consumer repos. Request it over the API:
  `gh api --method POST repos/signalxjs/<repo>/pulls/<pr>/requested_reviewers -f 'reviewers[]=copilot-pull-request-reviewer[bot]'`,
  then watch `.reviews[]` (a bot request does not show under `reviewRequests`).
- Consumer repos have a **merge queue**, like core. Queue the PR with
  `gh pr merge <pr> --squash --auto`; its title and body become the commit message.
  Wait until it has merged before you tag.

A CI job that resolved the previous version of a just-published sibling is registry
lag, not a code problem: `gh run rerun <run-id> --failed`.

Sibling pins (`@sigx/router`, `@sigx/cli`, …) are *not* touched by
`sync:core`; bump those by hand in the same PR to the versions the previous tier
just published.

If the repo has user-facing changes beyond the bump, file its docs-repo issue
before merging (`AGENTS.md` → Documentation).

## 5. Verification, per repo

Run the strongest verification the repo actually has, from `verify` in the
manifest. Unit tests run on `happy-dom` — they do not prove a real browser renders.

| Repo | Unit | Beyond unit |
|---|---|---|
| `monaco-editor` | `pnpm test` | **`pnpm dev:basic`** — interactive; `browserRequired`, so a human verifies it |
| `richtext` | `pnpm test` | **`pnpm --filter playground-example e2e`** — playwright: streaming keeps block identity, Shiki, copy, onLink |
| `zero` | `pnpm test && pnpm test:types` | **`pnpm --filter zero-playground e2e`** — playwright across chromium, firefox and webkit |
| `three` | `pnpm test` | `examples/game-hud` — `pnpm dev:hud` after `pnpm build`; the scene renders, WASD moves the ship, the HUD score updates |
| `mermaid` | `pnpm test` | `examples/basic` — build and serve; diagrams render and the theme toggle re-renders them |
| `i18n`, `ssg` | `pnpm test` | run an app from `examples/` and drive it in a browser |
| `ai` | `pnpm test` | `examples/chat` — `pnpm --filter chat-example dev` with the mock model |
| `terminal` | `pnpm test` | `pnpm showcase` — a TUI, not a browser surface |
| `lynx` | `pnpm test` | native (iOS/Android); no browser surface |
| `router`, `store`, `use`, `daisyui`, `cli`, `live-code` | `pnpm test` | none — unit tests are the verification |

For browser verification, start the app and drive it with the `claude-in-chrome`
tools: load the page, check the console for errors, exercise the repo's core
interaction, screenshot it, and attach the screenshot to the PR. On Windows,
confirm the dev server's PID actually changed after a restart before trusting what
you see — a stale process can keep serving the old port while the new one logs
"listening".

`"browserRequired": true` under a repo's `verify` in the manifest marks a verification
only an interactive session can run (`monaco-editor`: type in the editor, watch
completions and markers). A rollout agent does not attempt it: it aligns, merges and
reports amber with a `human queue:` reason and the command to run — known up front
instead of discovered at the end of a tier. `pnpm verify:ecosystem` requires
`verify.browser` alongside it.

## 6. Autonomy — when to publish, when to stop

Publishing is irreversible: npm versions are immutable, and a broken release can
only be superseded, never withdrawn. Two paths.

### Green — publish without asking

**All** of these hold:

- `pnpm sync:core` changed **only** `pnpm-workspace.yaml` and `pnpm-lock.yaml`
- no source file was edited to make anything pass
- `verify:catalog`, `build`, `typecheck` and `test` all passed on the **first** run
- the repo's verification (§5) passed in full — the browser surface where it has one, the
  manual step (`terminal`'s TUI showcase, `lynx`'s native build) where that is what it has
- the PR merged with no Copilot feedback requiring a code change

Then finish the job. **The version bump goes through a PR — every `main` in this org is
ruleset-guarded, so a direct push is rejected.** Do the bump on a branch, merge it, and
only then tag the merged commit:

```sh
# 1. Bump on a branch, never on main.
pnpm wt new <N>-release-vX.Y.Z --from main
cd <repo>/branches/<N>-release-vX.Y.Z
node scripts/bump-version.js minor      # or patch — see "Which version" below
# update CHANGELOG.md, then refresh the lockfile so CI's --frozen-lockfile passes:
pnpm install --lockfile-only
git commit -am "chore: release vX.Y.Z"
git push -u origin <N>-release-vX.Y.Z

# 2. PR it, let CI run, merge it.
gh pr create --base main --title "chore: release vX.Y.Z" --body "…"
#    …Copilot review, resolve threads, merge…

# 3. ONLY NOW tag — and tag the merged commit on main, not your branch.
cd ../main && git pull --ff-only origin main
git tag -a vX.Y.Z -m "vX.Y.Z" && git push origin vX.Y.Z

gh run watch -R signalxjs/<repo>        # release.yml
npm view <each published package> version --prefer-online   # confirm — partial tag runs are silent
```

> **Why not `git push --follow-tags`.** On the 0.13.0 rollout an agent ran it against
> `use`. The branch push was correctly rejected by the ruleset — but `--follow-tags`
> had already pushed the **tag**, which fired `release.yml` against a commit that was
> never on `main`. Tag present, release attempted, source absent: the worst of both.
>
> `gh api repos/OWNER/REPO/branches/main/protection` reports these mains as
> **unprotected**, because they are guarded by *rulesets*, which that endpoint does
> not see. Do not use it to decide whether a direct push is safe — assume it is not.
> Check rulesets instead:
>
> ```sh
> gh api repos/signalxjs/<repo>/rules/branches/main --jq '[.[].type]'
> ```
>
> If a tag did fire against a commit that never landed, delete it before anything
> else — `git push origin :refs/tags/vX.Y.Z` — and check npm, because a partially
> succeeded publish cannot be undone and forces a version bump.

### Which version

The published manifest decides, not the size of the core bump:

| What the align PR changed | Downstream release |
|---|---|
| a **published** core range — a 0.x core minor (`^0.15.0` → `^0.16.0`), a raised peer floor (`^1.0.0` → `^1.3.0` because the package now uses a 1.3 API), a core major | **minor** (a core major in a repo already ≥ 1.0: **major**) |
| only the catalog and lockfile — every core minor and patch from 1.0, since packages peer `^1.0.0` | **patch**, or **none** when `main` has nothing else unreleased |

In short: a core-minor catalog retarget that changes what users install ships as a
downstream minor; a within-range lockfile refresh ships as a patch, or not at all. A
repo that releases nothing still counts as published for the barrier — the version
already on npm accepts the new core.

### Amber — stop after the merge and hand back

**Any** of these:

- a source file had to change (a breaking-change migration, a type error, a test)
- a check needed a retry, or passed only after a fix
- a verification the repo HAS (§5 — browser or manual) could not actually be run; the unit
  suite does not substitute for it
- Copilot raised something that changed the code
- a sibling pin had to move by more than the expected minor

Merge the PR, then **stop before `git tag`**. Report: what changed beyond the
catalog, which check failed and why, and what you'd tag. A human decides.

### Amber and failed hold edge-wise

A publishing repo that did not publish (amber or failed) **holds exactly its
consumers**: every later repo whose `consumesSiblings` names one of its packages,
and — since a held repo publishes nothing either — their consumers in turn. Starting
one of those would resolve two copies of `@sigx/reactivity` with no error to show for
it. Every other repo in the later tiers **proceeds**; a private repo never
holds anyone. The 0.15.1 wave ran a blanket halt instead: `i18n` and `live-code` went
amber with zero downstream edges, and tiers 3–4 sat idle for nothing. Report the held
set — which repo, held by which sibling — alongside the ambers.

## 7. The orchestrator

[`.claude/workflows/ecosystem-release.mjs`](../.claude/workflows/ecosystem-release.mjs)
implements all of the above as a multi-subagent workflow: it reads `ecosystem.json`,
confirms core is fully published, fans one agent out per repo **within** a tier,
pre-flights the changelog (§3), barriers between tiers, classifies each repo green or
amber, routes `browserRequired` repos to the human queue (§5), holds the consumers of
anything that failed to publish (§6), and ends with a hand-back report. Run it rather than
re-deriving the procedure by hand:

```
Workflow({ name: 'ecosystem-release' })
Workflow({ name: 'ecosystem-release', args: { dryRun: true } })    # align + PR, never tag
Workflow({ name: 'ecosystem-release', args: { onlyTiers: [1] } })  # one wave at a time
```

The script is kept LF by `.gitattributes` — the Workflow tool's approval dialog rejects
CRLF as "control characters" — and accepts `args` as an object or a JSON string.

Start with `dryRun: true` on a release you have not driven before — it runs the whole
procedure and stops every repo at amber, so you see the shape of the rollout without
anything reaching npm.

It is a starting point, not a straitjacket — if a release has an unusual shape
(a breaking change that needs the same migration in six repos, say), read the
script, adapt it, and run the adapted version.

## 8. Keeping this honest

`docs/ecosystem.json` is the source of truth, and `pnpm verify:ecosystem` gates it
in CI. Update it — in the same PR — whenever:

- core adds or removes a published package (the check fails until you do)
- a repo joins or leaves the ecosystem
- a repo starts or stops consuming a sibling package (this can change its tier)

Then re-check against reality, which needs the network and so is not part of CI:

```sh
node scripts/check-ecosystem.mjs --remote
```
