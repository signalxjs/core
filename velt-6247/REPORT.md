# Errors of the full sigx app on Velt (velt-lang/velt#6247): stopped before the first count

Crew task T-1250. Stopped on 31 December 2026 at the coordinator's request: work on real sigx for
Velt waits until the POC on Velt's side is decided. **There is no count, no grouping and no small
program here.** The compiler had just finished building, and the first three checks were stopped
after less than two minutes, before they printed anything.

Velt commit: `437bbfc29cea9e30eda2a64b2e871929c5f5fea0`. sigx: 1.1.6.

## Counts

| Variant | "error:" lines |
|---|---|
| the example as it is | not measured (the task names 379; not confirmed here) |
| patch 1: the example calls `installOnWorkers` | not measured |
| patch 2: `serve` installs its handler | not measured |

## Velt's own faults found

None confirmed by running a program. The one candidate, from reading only, is the next section.

## Read in the sources, not run

- **`serve` does not use isolates at this commit.** `examples/apps/sigx-fullstack/server/main.velt`
  passes a plain closure to `serve`. In `packages/http-server/src` there is no `installOnWorkers`,
  `spawnOn` or `spawnWith`: `accept.velt` starts each connection with `spawn(..., { worker: to })`.
- **Velt's own comments say it does.** `std/net/tcp_listener.velt` (`workers()`): "http-server's
  `serve` installs its handler". `crates/velt_sema/src/ownership/local_async/worker_writes.rs`:
  "`installOnWorkers`, which http-server's `serve` calls". `std/package/manifest.velt` (`workers`)
  names `serve` beside `installOnWorkers`. So either the change to `serve` is missing or the
  comments are ahead of it. I did not find out which; velt#5224 is the issue the sources name.
- A guess, untested: part of the thread errors may come from this, since the handler crosses to the
  workers by the ordinary way instead of as an installed value.
- With isolates, a change that the app's own modules make to module state from a handler is an error
  unless `package.velt` `workers` names the module under `process` or `perWorker`
  (`worker_writes.rs`). `src/store.ts` holds the shared `BookStore`, which `addBook`, `likeBook` and
  `POST /api/books` change, so I expect `workers: { process: ["src/store.ts"] }` to be needed. Not tried.

## Issues

The GitHub API was not open to this session for velt-lang/velt. I saw #6247 and #6287 only as a
summary made from the web page, and of #5224 only its title. Read them again before relying on this:

- #6287 (sixteen small programs), comment of 31 December on this same commit: still refused are 9
  (index of an `EventTarget`), 11 (an interface that extends `Error`, #6342), 13 (options cast to
  other type arguments) and 14 (a record with symbol keys, #923).
- #6247: 23 of 27 sub-issues done. Its status of 25 December gives about 25 messages from 15 causes
  for `@sigx/server`.

## Patches (`patches/`)

They apply to the Velt commit above. None was ever checked by the compiler: all untested drafts.

- `0-sigx-1.1.6.patch`: 1.1.4 to 1.1.6 in `package.json` and `package.velt` (`__SIGX_VERSION__`).
  `pnpm install --no-frozen-lockfile` worked with it.
- `1-example-installOnWorkers.patch`: the example installs its handler and starts each request with
  `spawnWith(currentWorker(), ...)`. Open question: whether a lazily read `Request` and a streamed
  `Response` can go through that spawn.
- `2-http-server-installs-handler.patch`: `serve` installs the handler and starts each connection
  with `Installed.spawnWith`. The example stays as it is.

## To go on

1. Clone velt at the commit, `cargo build -p veltc --bin velt` (9 min 50 s here on 4 cores).
2. Apply patch 0, then `pnpm install`. `velt install` was not run: it needs the `velt` command from
   `packages/velt-cli` (CONTRIBUTING.md), which was not built.
3. In the example: `velt check server/main.velt`, alone, then with patch 1, then with patch 2
   instead. The three checks ran at the same time here and none had finished when stopped, so the
   time of one check is not known.
4. Group the "error:" lines, Velt's own faults first, with small programs that don't use sigx.
