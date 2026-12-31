# Changelog

All notable changes to SignalX (`sigx`) will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). From `1.0.0` on, all fourteen packages ship one version line under one contract (`docs/rfc-1.0.md`): breaking changes only at a major — anything that makes an existing, non-deprecated public usage fail to compile, throw, or observably do something different, including a stricter type, a warn that becomes a throw, and a changed return value for an input that already worked. A public API slated for removal is marked `@deprecated` with its replacement named, warns once in dev, and keeps working through at least one minor before the next major removes it. Raising the Node, TypeScript or Vite floor is a minor, announced one minor ahead; security fixes may tighten behaviour in a patch under `### Security`. Every user-facing change lands here under `[Unreleased]` in the PR that makes it.

## [Unreleased]

## [1.1.6] — 2026-12-24

### Fixed

- **Newer minifiers no longer create a function for each signal and each `computed`
  child (#843).** From Vite 8.4.4 on, the minifier moves a function that is used
  once into its call, so that it is created again on every call. `signal()` and the
  code for a `computed` child no longer have such helpers.
- **`@sigx/server`: a nested scope can supply its own request inside a server
  function's context (#849).** With `rq` or `createTestServerFnContext()` as the
  enclosing context of `runWithServerFnContext`, a nested scope for the same request,
  such as a render, failed with `Cannot set property request of #<Object> which has
  only a getter`.

## [1.1.5] — 2026-12-24

### Upgrading

- A build no longer has a `sigx-*.js` file (#838): the bundler decides where the
  runtime goes. A single-page app gets it in its main script, so browsers load it
  again after each release of the app. To keep it apart there, set
  `build.rollupOptions.output.manualChunks` in your Vite config. Don't do that in
  an app with resume or islands: the page would run the whole runtime at start
  again.
- Only for TypeScript code that adds members to the global `Error` interface:
  `ServerFnErrorShape` no longer extends `Error`, so they aren't on it (#831). It
  is still assignable to `Error`.

### Fixed

- **`@sigx/runtime-dom`: a bound `value` is no longer written back into an input
  that already holds it (#827).** Chromium took the write on each keystroke as a
  change by a script and then ignored `minlength` and `maxlength`: a form with
  too short a value was sent. In `<input type="number">`, a text that is no
  number yet (`-`, `1e`) and another spelling of the same number (`1.0`) are no
  longer replaced while typing. A model that changes the text still corrects the
  field. This needs a `model` or an `on*` handler such as `onInput` on the field or a
  parent; a field that only `addEventListener` listens to is written as before.
- **`@sigx/vite`: an app with resume or islands no longer runs the whole runtime
  when the page opens (#838).** The build put the runtime into a chunk named
  `sigx`, and a helper that the page's first script needs ended up in there too.
  In the resume example, the scripts that run at page load go from 61 to 4 kB
  (minified). On a page where every island waits, the runtime is still preloaded,
  but runs only when the first island hydrates.

### Changed

- **`@sigx/server`: after `isServerFnError(error)`, TypeScript knows `error.code`
  (#831),** such as `'version-skew'`. It was there at runtime already.

## [1.1.4] — 2026-12-24

### Upgrading

- Code that builds vnode objects by hand (`{ type, props, key, children, dom }`)
  must create them with `jsx()` instead. A copy of a vnode (`{ ...vnode }`) still
  works.
- If your production page logs the warning about two copies of a sigx package, fix
  that first: one copy no longer renders the other's elements.

### Security

- **An object that isn't a vnode is no longer rendered when it is used as a
  child (#825).** In development there is a warning. This is the same for a
  component's result, a slot and a root, on the client, on the server and in
  hydration.

## [1.1.3] — 2026-12-23

### Upgrading

- `onUpdate:modelValue` and `modelModifiers` set on a component that hands its
  model on to a native element now take effect (#818): the listener is called,
  and `trim`, `number` or a custom modifier changes what is stored. For a model
  made with `createModel(tuple, handler)`, only the handler writes; one that
  rejects a value is now obeyed.
- A component that reached the caller's listener with a wrapper of its own must
  drop it: `onUpdate:modelValue={v => props['onUpdate:modelValue']?.(v)}` beside
  `model={props.model}` now calls the listener twice and applies the modifiers
  twice. `model={props.model}` alone is enough.
- Only for a model processor: for a handed-on model it gets the model and the key
  `value`, no longer the state object and the name of its property.

### Fixed

- **`@sigx/runtime-core`: a model handed on to a native element keeps its
  listener and modifiers (#818).** `<input model={props.model}>` in a component
  wrote the state directly, past the caller's `onUpdate:modelValue` and
  `modelModifiers`. Writes now go through the model's own handler, for every
  form control and for processors registered by others. A listener set where the
  model is handed on was dropped too, also with `model:name`; it is now called
  after the caller's.

## [1.1.2] — 2026-12-23

### Upgrading

- Only for plugins that read `ComponentInstance.vnode`: it is now the
  component's current vnode, no longer the one from its first render (#812). The
  instance itself is still the same object for the component's whole life.

### Fixed

- **`@sigx/runtime-core`: removed children can be garbage collected (#774).** A
  child removed from a list stayed in memory, with everything its setup held,
  for as long as a sibling mounted together with it lived. Two internal links
  nothing read held it: `vnode.parent` and `__vnode` on host nodes. Neither is
  set any more. `VNode.parent` stays in the type, deprecated.
- **`@sigx/runtime-core`, `@sigx/server-renderer`: a component releases slot
  children that were removed (#812).** It kept the children of its first render
  in memory for as long as it was mounted, with everything their setup held, on
  the client and after hydration.
- **`@sigx/runtime-core`: `onUnmounted` no longer runs twice (#812).** It did for
  the content of a component that rendered `null` after its parent had
  re-rendered, when the component itself was removed later.

## [1.1.1] — 2026-12-23

### Upgrading

- If a `computed` child returns an array and you relied on only its first item
  being rendered, return that item instead: `computed(() => items[0])` (#800).

### Changed

- **`@sigx/runtime-core`: a `computed` child that returns an array renders every
  item (#800).** Beside siblings only the first item was rendered:
  `<p><b/>{computed(() => ['x', 'y'])}</p>` gave `<p><b></b>x</p>` and now gives
  `xy`, on the client and the server. As an only child it always rendered all of
  them. The list keeps its items' nodes as it grows and shrinks, as a plain array
  does.

### Fixed

- **`@sigx/server-renderer`, `@sigx/server`, `@sigx/runtime-dom`: no reads past
  the end of an argument list (#796).** A fetch handler called without a
  platform, a server function called without input and a directive given as
  `[directive]` read an element that isn't there. JavaScript gives `undefined`,
  so nothing changes on Node or in browsers; a Velt build stopped there.
- **`@sigx/runtime-core`: a `computed` child that is `null` or `false` renders in
  a Velt build (#798).** It read past the end of an empty list, which JavaScript
  allows and Velt doesn't. Nothing changes on Node or in browsers.

## [1.1.0] — 2026-12-23

### Added

- **`@sigx/server-renderer`: `SSRPlugin.server.claims` and SSR writers for Velt
  builds (#770).** In a Velt build a component whose factory carries an SSR
  writer (`ssrWriter`, exported under the `"velt"` condition of
  `@sigx/server-renderer/server`) writes its HTML directly instead of going
  through setup and vnodes. A plugin with component hooks can declare the
  components it acts on (`claims`); the others then keep their writer.
  Without `claims` the hooks run for every component, as before. Node builds
  don't load the module and never read `claims`.
- **`@sigx/ssr-islands`, `@sigx/resume`: a `"velt"` export condition (#771).**
  A Velt build gets each pack's server half without its client half, which it
  can't compile. Every other build resolves the same entry as before.
- **`@sigx/runtime-core`, `@sigx/server-renderer`: SSR precompile exports of
  the JSX runtime (#764).** A compiler of a server build can write static
  markup as HTML strings instead of one `jsx()` call per element:
  `jsxTemplate`, `jsxTemplateString`, `jsxEscape`, `jsxEscapeString`,
  `jsxAttr`, `jsxSoleChild`, and the constants `jsxTextSeparator`,
  `jsxSoleEmpty`, `jsxVoidElements` and `jsxRuntimeAttributes`, on
  `sigx/jsx-runtime` and `@sigx/runtime-core/jsx-runtime`. The server renderer
  writes the resulting `Template` vnode with the same bytes as the `jsx()`
  tree. A `react-jsx` build (TypeScript, Vite, the browser) never calls them,
  and client bundles tree-shake them away. `VNode['type']` gains
  `typeof Template`, so code that lists every possible type exhaustively needs
  that case too.
- **`@sigx/server-renderer`: Velt builds escape HTML with Velt's native
  escaper (#766)**, selected by a `velt` condition in the `imports` of
  `@sigx/runtime-core`, which holds the escaper. Node, Vite and the published
  dist are unchanged. Details in `packages/server-renderer/CHANGELOG.md`.
- **`@sigx/runtime-core` / `sigx`: the `SlotContent<TFill>` type is exported
  (#776)**, so a library's emitted declarations can name it. It is the type of
  `children` on a component that declares a `default` slot. Unexported, it was
  written out inline in a library's `.d.ts` wherever TypeScript expands a
  factory (`compound()` does), and cut off with `any`. TypeScript 7.1 cuts it
  off after one level, so users of a library built with it got no error for
  `[Symbol()]` as children, nor for a render-prop fill of the wrong shape next
  to an element. Type only: nothing changes at runtime or in what source
  accepts. Declarations built against this version refer to the new export, so
  a library that rebuilds against it needs this version as its minimum peer.

### Fixed

- **`@sigx/runtime-core`: renders that write each other's dependencies no
  longer hang a production build (#775).** The flush is synchronous and its
  runaway guards existed only in dev, so two components whose renders each
  write state the other reads (or renders that keep creating new ones) blocked
  the page forever. Production now refuses the enqueue once one render has
  been queued more than 128 times in a flush, or components created during the
  flush were queued more than 100,000 times. The loop ends, everything else in
  the queue still renders, and one `console.error` per flush reports it; the
  looping components show their last render. One update may re-render any
  number of components that already exist. Dev still throws `Unbounded render
  flush` for these loops, at lower limits.
- **`@sigx/runtime-core`: subscribing outside a component no longer warns
  (#780).** `Topic.subscribe`, `onTopicCreated`, `subscribeTopics` and a
  `transient` factory logged `onUnmounted called outside of component setup` in
  development. They now register the cleanup only inside a component's setup,
  as before, and stay silent elsewhere.
- **`@sigx/reactivity` / `@sigx/runtime-core`: a write to state an ancestor's
  render read, made while that render is still running, now re-renders the
  ancestor instead of being dropped (#739).** A component's first render mounts
  its subtree inline, so a descendant's `setup()` or `onMounted` writing a
  signal the ancestor read (a theme provider, a cold deep link routing from
  `onMounted`, signalxjs/lynx#1193) changed the state but left the old value
  painted. A scheduler (render) effect notified during its own run now owes one
  re-run, queued after the run unwinds and drained before `render()` or the
  write returns. It still never re-enters mid-run (#18). A render that writes
  its own dependency used to stop silently after one pass: it now re-renders
  until its state settles, or stops after 128 re-runs in a row, shows its last
  render and reports one `console.error`, which names the component in dev. It
  doesn't throw. Plain effects (no
  `scheduler`) keep dropping re-entrant notifications. Observable changes: an
  ancestor renders one extra time in these cases, and workarounds that
  re-render on mount "if the state moved on during the mount" are no longer
  needed.
- **`@sigx/runtime-dom`: restoring focus after a patch no longer suppresses
  the `focus`/`focusin`/`blur`/`focusout` events (#739).** The suppression
  hid only the restore half of a steal whose blur had already fired, so a
  focus-tracking handler was left believing a focused element was blurred —
  previously masked because its write was dropped mid-render. Handlers now see
  the element regain focus; code relying on `onFocus` NOT firing on that
  restore will see it fire once.
- **`@sigx/server-renderer`: the type of an internal style merge states what it
  returns (#790).** A string, `undefined` or `null` when an element and its
  directives have at most one style between them. Types only; the emitted
  JavaScript is byte-identical.
- **`@sigx/resume`: a refresh of several boundaries builds the marker index
  once, not once per swap (#479).** Details in `packages/resume/CHANGELOG.md`.

### Changed

- **`@sigx/server-renderer`: streaming a large table on Node costs up to about
  2% more than in 1.0.2 in the first streams of a process.** Rendering to a
  string shows no such cost. The renderer's new branches (#764, #770) came
  with it; the cause within them is not known. Measurements are on #764 and
  #772.
- **`@sigx/server-renderer`: a component whose children name no slot no longer
  allocates a named-slot dictionary (#765).** Same slots, same order.
- **`@sigx/runtime-core`, `@sigx/server-renderer`: a render function returned
  by `setup()` is never taken for a promise (#768).** Only a render function
  that carries its own `then` method is affected; it could not render before.

## [1.0.2] — 2026-12-18

### Fixed

- **`@sigx/server-renderer`: hydration removes server-rendered nodes no client
  vnode claims (#733).** When the client's first render disagreed with the
  server's HTML inside an element, the mismatch recoveries inserted the
  client's node and left the server's in place, untracked, so the first patch
  drew the client's version next to it (a code block hydrated from
  highlighted SSR spans showed every line twice). Unclaimed server nodes are
  now removed, except where a prop (`innerHTML`, `textContent`) wrote the
  element's content; `__DEV__` warns when they include real content. A page
  observes this only where SSR and client already disagreed, including nodes a
  script or browser extension injected into a sigx-rendered element before
  hydration. Details in `packages/server-renderer/CHANGELOG.md`.
- **`@sigx/server`: a client disconnecting mid-stream no longer logs a handler
  error (#728).** A cancelled `serverStream` body used to surface
  `ERR_INVALID_STATE: Controller is already closed` as `[sigx server] "<name>"
  threw` (and through `onError`). A cancel is now the normal end of the
  stream: the late value is dropped, nothing is reported, and the generator is
  still returned so its `finally` blocks run.
- **`@sigx/runtime-core`: types state what the code already does (#757, #758).**
  `useData`'s implementation signature accepts the server-function tuple its
  overload promises (`resolveKeyResult`'s parameter widens to match), and the
  `Defer` and directive markers are declared on `ComponentFactory`
  (`__defer?`) and `DirectiveDefinition` (`[__DIRECTIVE__]?`). Types only, all
  additive, and the emitted JavaScript is byte-identical; found compiling the
  server renderer with Velt (velt-lang/velt#379).

## [1.0.1] — 2026-09-18

### Fixed

- **`@sigx/vite/server`: the dev client-stub HMR tail no longer crashes under
  vitest (#726).** The tail that #716 appends to every client stub in serve
  mode read `import.meta.hot.data` unguarded. Vite's client always has it; vitest
  4's module runner hands every module a no-op `import.meta.hot` (accept, on,
  …) with **no** `data`, so any test importing a `*.server.ts` module in a
  client environment threw `Cannot read properties of undefined (reading
  'sigxServerFn')` at module evaluation — found by the ecosystem alignment
  (signalxjs/cli#115's scaffolded `--features server-fn,testing` project).
  The tail now touches `data` only when the hot context has it; without
  `data` there is no re-evaluation to detect, so the helper simply never
  loads. Dev-server behaviour is unchanged.

## [1.0.0] — 2026-09-18

> **1.0.0 is the stability contract** (`docs/rfc-1.0.md`, #676, #633): all
> fourteen packages on one version line, breaking changes only at a major
> from here on, and every package except `sigx` peers on the family at
> `^1.0.0` — an app owns the single copy of `@sigx/reactivity` /
> `@sigx/runtime-core`, and a second copy is named at runtime. Upgrading
> from 0.15: `docs/migrations/1.0-serverfn.md` is the one migration; the
> other breaking entries below are each marked with the issue that decided
> them.

> **rfc-server-v5 (#692) — the 1.0 server-function consolidation** is every
> entry marked #692 below (`Removed` / `Changed` / `Added`); the design is
> `docs/rfc-server-v5.md` and the migration `docs/migrations/1.0-serverfn.md`.

### Removed

- **`@sigx/server`: the direct authoring form and the eight loose wrapper
  stamps (#692, rfc-server-v5 §1.1/§1.5).** `serverFn(async (rq, …) => …)`
  and the multi-argument `serverStream` shapes are gone — one options form,
  one `input` (or none), the arity guard universal. `ServerStreamInputOptions`,
  `ServerPolicyOp.args`, `ServerFeatureOp.args`, and `__sigxFn` /
  `__sigxName` / `__sigxStream` / `__sigxGet` / `__sigxCacheControl` /
  `__sigxForm` / `__sigxAnon` / `__sigxInvalidates` are removed; the wrapper
  carries one frozen `__sigx: ServerFnDescriptor`, and `__sigxKey` is the
  only cross-package brand. See `packages/server/CHANGELOG.md` and
  `docs/migrations/1.0-serverfn.md`.

### Added

- **`@sigx/vite/server`: server-function HMR — the browser half (#716).**
  The backend half was already live (`vite dev` resolves every call through
  the SSR module runner per request); now an open page follows: save a
  `*.server.ts` module, an inline `serverFn` carrier, or a server-only module
  behind one (`db.ts`), and every mounted `useData(fn)` cell on the affected
  keys refetches in place — no reload, client state kept, no 409. Every dev
  client stub module self-accepts and, on re-evaluation, hands its keys to
  the new `serverFnHotUpdate(hot, keys)` export of `@sigx/vite/hmr` (sweeps
  the SSR blob, refreshes mounted cells — via the `@sigx/cache` seam when
  installed — and hands the update back to Vite with `hot.invalidate()` when
  nothing on the page reads the keys live). A server-only dependency edit is
  routed to the stubs behind it by walking the SSR graph upward (a walk that
  reaches a rendered root keeps the `sigx()` full reload); `sigx()`'s
  server-only reload consults `sigx:server`'s `api.hotStubModulesBehind`
  first, so either plugin order routes the edit identically. Pages that hold
  no stub for the edit — the module graph is per server, Vite's HMR per
  page — hear a broadcast `sigx:server-fn-update` event through a listener
  the plugin injects into every dev document, and reload as before. Limits:
  server-rendered HTML with no live reader stays until a reload; `serverApp`
  edits keep the full reload; module-level state resets on re-evaluation.
  README: "Dev HMR — what refreshes in place".

- **`@sigx/runtime-core/internals`: `mountedKeys()` (#716).** The canonical
  keys with at least one mounted `useData` cell — the live readers, as
  opposed to `restoredKeys()` (what the SSR blob holds whether or not
  anything reads it). What a caller deciding "refresh in place, or reload?"
  needs; `invalidateKeys`'s touched count cannot answer it, since the blob
  carries keys on resume/islands pages that have no live cell. Size limit
  for the `runtime-core (incl. renderer internals)` entry: 14.3 → 14.35 KB.

- **`useData` tuple keys accept JSON-object elements (#694).** A tuple
  element may now be an array or a plain object of JSON values, not only a
  primitive, so `useData(() => [getCart, { userId }])` keys directly — the
  norm now that a server function takes one input object (rfc-server-v5).
  Identity is key-SORTED canonical JSON (`canonicalKeyJson` on
  `@sigx/runtime-core/internals`, used by `@sigx/cache`'s store and mirrored
  byte-for-byte in `@sigx/server`'s boundary-refresh matcher), so
  `{ a, b }` and `{ b, a }` are one key and a tuple-prefix pattern with an
  object element matches a read spelled in another order. Primitive-only
  tuples canonicalize exactly as before — no existing key string changes.
  Class instances, `Date`, `Map`, `undefined` and `bigint` anywhere in a
  tuple still dev-throw; the `KeyJson` type is exported. Server-declared
  `invalidates` tuples accept the same shapes.

- **`@sigx/reactivity` / `@sigx/runtime-core`: a duplicate-copy guard (#633
  phase 1, rfc-1.0 §3.4).** Each of the two singleton packages now stamps a
  hidden control seam at module init — `__SIGX_REACTIVITY__` and
  `__SIGX_RUNTIME_CORE__`, `{ version, url }`, registered in `docs/seams.md`
  with `readCopyStamp` on `@sigx/reactivity/internals` as the one accessor.
  A second copy evaluating from a different file (two installed versions, a
  bundler that inlined one) **throws in dev**, naming both versions and both
  module URLs, and **warns once in prod** and continues. The same file
  re-evaluating (an in-process Vite restart, an HMR `?t=` re-import,
  `vi.resetModules()`) restamps silently; one file loaded twice into one realm
  (the #425 shape) is not something the guard can see and stays
  `hasForeignToken`'s job. Until now two copies were a silent install and an
  incomprehensible runtime — signals written through one copy never reached
  effects tracked by the other, with no message at all.
- **`@sigx/vite/lib`: `defineLibConfig` defines `__SIGX_VERSION__`** — the
  `version` of the root's `package.json`, in both the dev and the prod pass,
  omitted when the root has no versioned manifest. The copy stamps read it;
  a package built with `defineLibConfig` may too. Sources read it through
  `typeof __SIGX_VERSION__ === 'string' ? … : 'unknown'` so an unbundled
  evaluation never throws.
- **`virtual:sigx-app` / `dist/server/sigx-app.js` export
  `assetsFor(entries, base?)` (#501).** Per-route asset resolution —
  `collectAssets` over the inlined client manifest with the resolver body
  baked into the module — so the emitted module still imports nothing on any
  platform and a production server never needs `@sigx/vite`. That package is
  a devDependency and a build tool: `examples/spa-ssr` and
  `examples/ssr-islands` did `await import('@sigx/vite/ssr')` in production
  and booted only while dev dependencies happened to be installed
  (`npm ci --omit=dev` broke them); both now read `template` and `assetsFor`
  from `sigx-app.js`. Typed on the `virtual:sigx-app` ambient in
  `@sigx/vite/client` (whose type import now points at the edge-clean
  `/assets` entry). `@sigx/vite/assets` is unchanged as the lower-level
  escape hatch.

- **`@sigx/runtime-core`: `peekRestored` / `invalidateRestored` are public
  (#449).** The `__SIGX_ASYNC__` page blob's read and invalidate half is now
  exported from the root entry (and so from `sigx`), not only from
  `@sigx/runtime-core/internals`, completing the blob's public contract: `ctx.registerSerializedState` writes
  on the server (#407), `reviveFromServer` decodes on the client (#434), and a
  state-owning pack now seeds through a covered surface — `@sigx/store`
  reached both from `/internals`, which the 1.0 contract (#677 §1.2) does not
  cover. The same functions, not copies; `/internals` keeps exporting them
  alongside `writeBack`/`restoredKeys`, which stay engine-and-cache-only. The
  JSDoc now spells out the contract: reads do not consume (instance scope is
  the peek-then-invalidate opt-in), presence is own-key membership, servers
  always miss, and **the value is shared with the blob, not a private copy** —
  copy before handing it to reactive state.
- **`@sigx/runtime-core`: `CombinedOf<F>`, `PropsOf<F>`, `RefOf<F>`,
  `SlotsOf<F>` (#535).** Public type aliases that take a `ComponentFactory`
  apart — the declaration it was built from, the stripped props view, the
  exposed ref, the slot table — so a factory-transforming type
  (`@sigx/zero`'s `Adapted`, which swaps events while keeping ref and slots)
  is written as `ComponentFactory<Omit<CombinedOf<F>, X> & Y, RefOf<F>,
  SlotsOf<F>>` instead of reading the `@internal` `__events`/`__ref`/`__slots`
  brands by name. `RefOf` is the same read as the existing `Exposed`; the
  brands may now be renamed without breaking downstream types.

- **`@sigx/resume`: `ResumeManifest.handlers` does what it says — handler
  chunks are modulepreloaded (#410, rfc-1.0 §4.8).** The field was documented
  as "modulepreload hints" and emitted by the build, but nothing consumed it:
  `resumePlugin` had no `assets()` hook, so a resumable page's first
  interaction paid a cold fetch for its handler chunk. The pack now implements
  the same `assets()` hook `islandsPlugin` uses: the transform stamps each
  component's handler symbols on its factory (`__resumeQrls`, next to
  `__resumeId`), the plugin maps the symbols of every boundary the request
  actually claimed through `manifest.handlers`, and the document gets one
  `<link rel="modulepreload">` per distinct handlers chunk in its first shell
  flush. A page without a resume boundary emits nothing; hydrate-mode
  components (no symbols) and manifest-less dev renders emit nothing; the
  component (upgrade) chunk is never warmed — upgrade-on-write stays lazy.

- **`provideTypeHandlers` is exported from the `@sigx/runtime-core` and
  `sigx` roots (#692, rfc-1.0 §1.2's promotion rule, the #449 precedent).**
  `@sigx/server/plugin` was the last first-party pack importing it from
  `sigx/internals`; a third-party pack can now register an app's type
  handlers without `/internals`. `TYPE_HANDLER_TOKEN` stays internal.

### Changed

- **`@sigx/vite` islands: an island that reads `ctx.slots` is a build
  error (#709).** An islands app hydrates in `boundaries: 'explicit'` mode —
  every island mounts from its boundary record, which carries serializable
  props and nothing structural — so an island consuming its slot rendered
  its outlet empty on the client while the server-rendered slot nodes sat
  in the DOM unowned, to be rendered over by the next update. That was
  silent; `sigxIslands()` now refuses the module
  (`[sigx:islands] <file>:<line>:<col>: island <Name> reads ctx.slots — …`,
  every offending island in one error), using the same detector as the
  resume transform's rule (rfc-1.0 §4.5). Only the module's exported
  islands are judged — a local helper component beside them may consume
  slots freely. Pass the content as data props, or make the slot-providing
  parent the island. Before: such an island built, and its slotted content
  survived hydration only until the first re-render of the outlet.
  `islandsPlugin()` also stamps `refreshable: false` on a record whose
  usage site passed `children`/`slots`/`$models` (the shape resume
  already used), and the core hydrator warns in dev when it mounts from
  one — the net for what the transform cannot see (a slot read through a
  helper, a usage site handing children to an island that ignores them).
  `ResolvedBoundary` gains an optional `refreshable?: false` so any pack
  can return that verdict from `resolveBoundary`.

- **`@sigx/server/client`, dev only: a stub sends the page's newest version
  tag for its key (#716).** A mounted `useData(fn)` holds the stub from
  before an edit; it now calls the hot-updated function instead of 409ing.
  `__DEV__`-gated — the production entry is byte-identical. Details in
  `packages/server/CHANGELOG.md`.

- **`@sigx/vite/resume`: `ctx.slots` in a component with handlers is a
  build error (#702 phase 6).** It used to fall back to wake-on-interaction
  — whose wake goes through the same data-driven upgrade, which mounts the
  component from its serialized record with no children and no slots: on
  first interaction the slotted content was orphaned and any fallback
  rendered over it. No runtime can rebuild vnodes that were never
  serialized, so `resumable components cannot consume slots` is now a
  located build error (direct, destructured, aliased or rest access). A
  slot consumer with no handler site never upgrades and is left alone.
  `ResumeComponent.mode` is `'hydrate'` for ineligible handlers only.

- **`@sigx/vite/resume`: a handler that reads what the props snapshot
  cannot carry is ineligible (#702 phase 4).** `$scope.props` is the
  boundary record's serialized data — `serializeBoundaryProps` drops
  `children`/`slots`/`$models`/`key`/`ref`, every function, symbol and
  `undefined`, and every `on*` key — so `ctx.props.onSelect(id)` compiled
  to a call on `undefined` and `ctx.props.children` to nothing. Calling a
  props member (directly, or through a local it was bound to), reading an
  `on*` prop, or reading a stripped key (directly, by computed string key,
  by destructuring, or under a TS wrapper) now makes the component
  ineligible with a reason naming why the value never arrives. Plain data
  reads rewrite as before. The README now states that the snapshot is a
  public payload.

- **`@sigx/vite/resume`: `data-sigx-pd` is stamped only for an
  unconditional top-level `preventDefault()` (#702 phase 3).** The loader
  applies the stamp on every event for the page's lifetime, so a guarded
  call was cancelling the default always (a `keydown` handler cancelling
  Enter conditionally cancelled all typing on that input), and an indirect
  one — the event aliased, destructured, or handed to a helper — or an
  imported handler got no stamp at all, so a `<form>` submitted natively
  before the handler chunk loaded. Now: on an element with a native
  default (`form` submit/reset; `click` on `a[href]`, a non-`type="button"`
  button, submit/reset/checkbox/radio/image/file inputs, `label`,
  `summary`; `keydown`, `wheel`, `touch*`, `drop`, … anywhere) a guarded or
  indirect call and an imported handler make the component ineligible with
  a reason (wake-on-interaction restores the author's semantics exactly);
  on any other element a guarded call extracts without a stamp.
  `ExtractedHandler.preventDefault` means "unconditional"; new
  `ResumeExtraction.pdEvents` (the stamped types) rides into
  `virtual:sigx-resume/entry` as `initResume`'s fourth argument. The
  native-default table is `hasDefaultAction` in `resume-extract.ts` (an
  internal module, exported for the tests — not a `@sigx/vite/resume` API).

- **`@sigx/vite/resume`: five more silent shapes are diagnosed (#702
  phase 2, rfc-1.0 §4.5).** Each compiled without a word and misbehaved
  only in the prod build:

  | In a resume module | Was | Now |
  |---|---|---|
  | setup context destructured (`({ signal, props }) => …`) or absent, in a component with handler sites | captures misread as globals, no `data-sigx-b` stamp — the handler chunk referenced undefined names | build error `resume components must take the setup context as a single identifier parameter` |
  | an `on*` handler passed to a child **component** tag | silently kept in resume mode; the handler was dead on the client | build error naming the tag |
  | spread props (`{...rest}`) on a host element | silently resume mode, whatever the spread carried | ineligible (wake-on-interaction) with a reason; a handler-free object literal — inline or a setup-scope `const` — is exempt |
  | `onUpdate:modelValue` / any namespaced `on*:*` on a host element | silently ignored; a QRL next to it read the stale server value | ineligible with a reason (`not a DOM event`) |
  | either of the two above on a component with named signals but **no** host-element handler | silently resume mode | build error — with no wake carrier, hydrate mode would be just as dead |
  | a generator handler | re-emitted as an arrow; the build died inside type-stripping, unattributed | ineligible with a reason |

  Setup-scope locals are now collected even for a ctx-less component, so a
  capture there can never fall through to "unresolved ⇒ global" again.

- **The app owns the copy: every package except `sigx` now PEERS on the
  sigx family (#633 phase 2, rfc-1.0 §3.2).** `sigx` still brings
  `@sigx/reactivity`, `@sigx/runtime-core` and `@sigx/runtime-dom` in as
  dependencies; everything else declares what it needs from the family as a
  `peerDependencies` caret on the published version (`^1.0.0` from 1.0):
  runtime-core → reactivity; runtime-dom → reactivity + runtime-core; cache →
  reactivity + runtime-core; server-renderer, server → `sigx`; ssr-islands,
  resume → `sigx` + server-renderer; `@sigx/vite` → `sigx` (was `*`) with
  the four packs as optional peers (were `*`); the three adapters →
  `@sigx/vite` (was `*`). `@sigx/serialize` stays a plain dependency
  wherever it is used — a zero-dependency leaf, harmless duplicated. What an
  existing install observes:
  - an app that installs `sigx` plus the packs it uses: nothing changes —
    the peers resolve to the copy it already has, and a second copy of
    reactivity can no longer be installed beside it by a lagging library.
  - a project that installed only `@sigx/runtime-core` (or `@sigx/cache`,
    a pack, an adapter) and never `sigx`: npm 7+ and pnpm auto-install the
    missing peer, so it still resolves — with an unmet-peer notice naming
    what to add. Add `sigx` (or the named package) to the app's
    `dependencies`.
  - a library that bundled or depended on its own copy of core: it now
    resolves the app's — the pattern the 0.15.x actors incident was made of.
  `pnpm verify:pack` asserts every family peer in every tarball is the caret
  on the packed version, so a `*` cannot come back. All fourteen manifests
  now carry `publishConfig.access: public` (six relied on the publish flag).
  The consumer side (peers + `devDependencies: "catalog:"` written by
  `sync:core`, asserted by `verify:catalog`) ships from
  `signalxjs/repo-template`.
- **`@sigx/vite`: `optimizeDeps.exclude` also collects `@sigx/*` names from
  the project's `peerDependencies`** — a library's own playground is served
  from a manifest that now declares its companions as peers.
- **`@sigx/vite/server`: transform-time server-function problems are build
  errors (#692, rfc-server-v5 §1.7, the rfc-1.0 §4.5 posture).** Each of
  these used to warn (or say nothing) and surface later as a browser
  runtime failure or a silently missing route:

  | In a `*.server.*` module | Was | Now |
  |---|---|---|
  | `export * from './x'` / `export { a } from './x'` (value re-exports) | warning; the client stub silently lacked the names | build error |
  | `export default serverFn(…)` / `export { fn as default }` | warning; stubbed as `__serverOnly` | build error |
  | `const fn = serverFn(…)` never exported | silently omitted from the stub | build error |
  | `let`/`var` binding, or `serverFn(…)` inside a function/expression | not extracted, no message | build error (the inline form already errored) |
  | a spread inside the `serverFn({ … })` options literal | warning | build error |
  | non-literal `id` | warning + fallback to the file-derived id | build error |
  | `form: someBool` / `allowAnonymous: someBool` (present, not the literal `true`) | silently not a form target / not anonymous | build error |
  | the removed direct form `serverFn(async (rq, …) => …)`, a variable options object `serverFn(opts)`, zero or two arguments | extracted, then threw on first call at runtime | build error — exactly one object-literal argument (`satisfies` / `as` / `!` / parentheses around it erase and are fine); a spread in a `serverStream` literal is now checked like a `serverFn` one |

  The inline (co-located) form mirrors the spread, `id` and literal-`true`
  errors. Also: the default `include` now covers `**/*.server.mts`, `.js`
  and `.mjs` — the extractors already parsed them, only the filter did not
  match — and the `@sigx/server` browser-entry messages name the wider
  pattern.

- **`@sigx/server` + `@sigx/vite`: one route per function; version skew is
  a 409 (#692, rfc-server-v5 §1.3/§1.4/§1.6).** The stable key `<id>/<name>`
  is the only route and registry key; the content hash is a version tag the
  stub sends (`"v"` in the POST envelope, `?v=` on GET reads) and the
  endpoint 409s with `code: 'version-skew'` on a mismatch (404 = unknown
  function). `virtual:sigx-server-fns` emits one `{ version, load }` record
  per key (a duplicate key across files is a build error; a client import
  or a `role: 'client'` import is a build error); `sigxServer({ stubSymbols })`
  is gone; `ExtractedServerFn.symbol`/`.stableSymbol` → `.key`/`.version`,
  `mintSymbols(name, source, …)` → `mintIdentity(name, callNode, …)` (the
  version seed is the normalized AST — a reformat keeps it), and
  `api.resolveServerFn` returns `{ key, form }`. Every endpoint entry takes
  `functions: serverFns` (the `resolve` callback stays as the escape
  hatch; exactly one, else a boot throw). Stub factories:
  `__serverFnStub(key, name, endpoint, version, flags)` /
  `__serverStreamStub(key, name, endpoint, version)`. The example entries
  and the cloudflare/vercel/netlify scaffolds pass `functions: serverFns`;
  the bun example now passes `serverFnBase` to both routing sites (#563).
  Details and the old→new table in `packages/server/CHANGELOG.md`;
  migration in `docs/migrations/1.0-serverfn.md`.

- **`@sigx/server`: the handler takes one object, `handler({ input, rq })`
  (#692, rfc-server-v5 §1.2).** Streams: `async function* ({ input, rq })`.
  `handler(rq, input)` → `handler({ input, rq })`; `handler(rq)` →
  `handler({ rq })`; a no-schema typed input annotates the object
  (`({ input }: { input: Foo })`). Policies, middleware, `perRequest` and
  `invalidates` keep their positional shapes. Also: in-process
  `info.symbol` is now the stamped key instead of `''`;
  `stampServerFnKey(fn, key)` requires the key. Full table in the package
  changelog.
- **`@sigx/runtime-core`: the default `useData(fn)` fetcher threads the
  cell's abort signal (#692, rfc-server-v5 §1.8).** A fn-headed tuple now
  calls `fn.with({ signal: ctx.signal })(input)` when the ref exposes
  `.with` (every `@sigx/server` wrapper and stub does), so releasing the
  sole consumer of a cell aborts the RPC — before, the signal was dropped
  and the fetch ran to completion. `ServerFnDataRef` gains an optional
  `with` member; a hand-built ref without one is called directly as before.

- **`@sigx/runtime-core` no longer declares `JSX.IntrinsicElements` (#529,
  rfc-1.0 §4.1).** The `[elemName: string]: any` index signature is gone:
  runtime-core has no elements of its own, and a platform package declares
  the ones it can render by global merging (`@sigx/runtime-dom` for HTML/SVG;
  a terminal or native renderer for its own). Per consumer:
  - an app on `sigx` / `@sigx/runtime-dom`: real tags are typed by
    runtime-dom's table before and after. An unknown tag (`<blink>`) used to
    typecheck as `any` wherever runtime-core's source was in the program
    (the examples, a workspace consumer); it is an error now — the table
    wins, as it was always meant to.
  - a headless renderer on `@sigx/runtime-core` alone: the published dist
    gave it no `JSX` namespace at all (see *Fixed*); from source, every tag
    was `any`. It now gets the base and **must declare its own
    `IntrinsicElements`** — the pattern that breaks, and the one the
    runtime-core README "Non-web renderers" now shows next to the matching
    `ComponentSetupContext` augmentation for `ctx`.
  No runtime change.

- **`@sigx/runtime-core`: only vnodes the runtime created bypass the props
  proxy (#274, rfc-1.0 §4.7).** `ctx.props` hands a vnode-valued prop back
  raw (#191) — and decided "is this a vnode?" by shape: any object carrying
  `type`, `props`, `children` and a `dom` key was returned `toRaw()`, so a
  plain data prop of that shape (a CMS node, an editor AST) silently lost
  reactivity. The check is now an internal brand every runtime creation site
  stamps (`jsx()`, a direct component-factory call, the render-result and
  SSR/hydration normalizers), never the shape. Per input:
  - a vnode from `jsx()` / TSX or from calling a component factory, or an
    array whose first element is one: raw before, raw after — unchanged.
  - a plain object with `type` / `props` / `children` / `dom`: raw before
    (untracked), a reactive proxy after — it re-renders like any other prop.
  - **a vnode literal assembled by hand** (`{ type: Comp, props, key: null,
    children: [], dom: null }`, as a test helper or a library building
    elements without `jsx()`) passed as a prop: raw before, a proxy after,
    which the renderer must not receive (#191). This is the pattern that
    breaks; build such elements through `jsx()` or by calling the factory.
  The brand is a module-local symbol, not exported: nothing downstream can
  spell it, and a second copy of the runtime does not recognise it.

- **Release tooling hardened for 1.0 (#363).** `scripts/verify-pack.js` now
  packs and smoke-tests all 14 publishable packages — `@sigx/resume`,
  `@sigx/cache` and `@sigx/server` were never pack-verified — from one list
  (`scripts/packages.js`) shared with `scripts/publish.js` and cross-checked
  against `packages/*` on disk, and it fails if any tarball manifest still
  carries a `workspace:`/`catalog:` range (the header claimed this check for
  months; it did not exist). Every runtime export subpath of every tarball —
  derived from the packed `exports` maps, minus `./internals` — is now
  imported under Node from the installed tarballs, in both dev and
  production conditions.
  `scripts/publish.js` reads every package's dist-tag back from the registry
  after the wave and exits non-zero on any mismatch with the local version.
  `scripts/bump-version.js` accepts exactly `patch|minor|major|<semver>`
  (prereleases like `1.0.0-rc.0` included; `+build` metadata rejected — npm
  strips it, so it could never verify); any other argument — `--help`
  used to bump all 14 packages — prints usage and exits 2 without writing;
  `--dry-run` added. Tooling only; no package behaviour changes.
- **`@sigx/server`: the middleware cadence and the feature seam are
  documented (#628).** Docs only — behaviour is unchanged and frozen for 1.0
  (RFC #677 §4.2). `ServerMiddleware`'s JSDoc and the README now state that
  the chain runs once per *operation* (every wire call, stream open and
  in-process call — five data cells in one SSR render run it five times)
  while `authenticate` is memoized per request store, and point to
  `perRequest` for once-per-request work. `ServerFeatureContext`
  cross-references the `__sigxAnon` wrapper stamp core's endpoint reads for
  anonymity, and `enter()` is documented as the wire entry for a feature
  that owns the raw `Request`, `prelude()` for one that already holds a
  context. The seam additions #628 proposes (`configured`, `wrap()`, the
  identity gate alone) are 1.x.
- **npm keywords for `sigx`, `@sigx/runtime-dom` and `@sigx/vite`
  (#606).** Metadata only: the three packages still publishing
  `keywords: ["SignalX"]` now carry real lists (signals, reactivity,
  fine-grained, components, jsx/tsx, ssr; `vite`/`vite-plugin` for the
  plugin) in the style of the other eleven. Takes effect on the next publish.

- **`@sigx/vite/resume`: three transform-time faults are BUILD ERRORS, not
  warn-and-skip (#409, rfc-1.0 §4.5). Breaking** for a project that relied on
  the build passing with any of these — each used to leave the component
  silently broken (or silently non-resumable) in prod with at most a console
  line:
  - **Duplicate resume component name across modules.** Was: `console.warn`,
    first file wins, the second is dropped from the registry and manifest. Now:
    the transform of either file, the `virtual:sigx-resume` registry and the
    manifest all fail with `duplicate resume component name "X": a.tsx and
    b.tsx both export it`. Two resume modules exporting `Counter` — say a
    copy-pasted file — now fail the build until one is renamed.
  - **A component reachable only as `export default`** (`export default
    component(...)`, `export default Counter`, `export { Counter as default }`).
    Was: silently non-resumable. Now: `resume components must be named exports`,
    with `file:line:col`. A default export that is not a component, or a named
    export additionally aliased to default, is still fine.
  - **A handler that binds or references `$scope` / `$el`** (as a parameter,
    local, named signal or destructured prop). Was: an ineligible-handler
    warning and the whole component downgraded to wake-on-interaction. Now: a
    build error naming the handler. Member and key positions (`obj.$scope`,
    `{ $scope: 1 }`) stay allowed.
  The runtime faults keep their `__DEV__` warnings — single-element-root
  violation, a renamed signal dropping buffered writes, wake swallowing the
  triggering event — and are now documented as the pack's contract in
  `packages/resume/README.md`, "Writing resumable components → The contract",
  together with the two-place `refreshComponents` wiring and the
  `createBoundaryRefresh({ plugins })`-never-sees-app-DI rule (rfc-1.0 §4.3).

- **`@sigx/vite`: the dev-time single-copy pin no longer writes
  `resolve.alias` entries; it is a `resolveId` step (#655).** Vite runs
  `vite:alias` before any `enforce: 'pre'` plugin, so your own aliases of any
  form — object or array, exact key, a scope or trailing-slash prefix, a
  RegExp, a key on the queried form — take precedence by Vite's own ordering
  (an alias merged from the plugin's hook used to shadow a prefix alias, and
  a plugin ordered after `sigx()` that read `config.resolve.alias` saw the
  plugin's entries added to yours; both are gone — later plugins now see
  your alias map unchanged). Subpaths without a literal `exports` entry
  (wildcards such as `./themes/*`, exports-less packages) are resolved per
  import through Node's resolver from the same installed copy the bare name
  pins to, and left to Vite's resolver when that fails — so a nested
  duplicate install of such a package would then load from that copy, the
  same as for any package the plugin does not pin. The set of pinned
  specifiers (bare name + literal `exports` subpaths of every installed
  `@sigx/*` package) and the files they pin to are what they were.

### Fixed

- **`@sigx/resume`: the loader registers `passive: false` only where a
  `data-sigx-pd` stamp exists; non-bubbling events replay on the target
  only (#702 phase 5, #708).** `initResume` takes the build-wide list of
  pd-stamped event types (`@sigx/vite`'s entry passes it) and leaves
  `passive` unspecified for every other type, so a page whose
  `touchstart`/`touchmove`/`wheel` handlers never cancel no longer
  forces a scroll-blocking document listener for its lifetime; an entry
  from an older `@sigx/vite` passes no list and every listener stays
  non-passive as before. And `focus`, `blur`, `mouseenter`, `scroll`, …
  (`bubbles === false`) no longer walk every ancestor carrier on replay —
  handlers a live listener would never have seen are no longer invoked,
  and boundaries there are no longer woken.

- **`@sigx/server-renderer`: `<link rel="modulepreload">` carries the
  request's CSP nonce (#702 phase 8, #713).** `script-src` governs module
  preloads, so under a nonce-only policy every preload `renderDocument`
  emitted — the app's `assets`, the boundary chunks, and the
  pack-contributed ones (`@sigx/ssr-islands`, `@sigx/resume`'s handler
  chunks) — was blocked and logged while the `<script>` tags next to them
  carried the nonce. All three now stamp `SSRContextOptions.nonce` like
  `scriptOpen` does; byte-identical output without one, stylesheets
  (`style-src`) untouched.

- **`@sigx/vite/server`: inline extraction no longer throws on an
  expression-bodied arrow whose body is another arrow (#717).** A
  non-`*.server.ts` module with a module-scope `serverFn` and a
  `component(() => () => null)` crashed the scope walk
  (`TypeError: object is not iterable`): the outer arrow's body is the
  inner `ArrowFunctionExpression`, whose `body` is an expression, not a
  statement list. In dev the transform logged `inline extraction failed`
  and served the last good client module (or a throwing one); in a build
  it failed outright. An expression body has no top-level function
  declarations to hoist, so the walk now skips the hoist pass for it.

- **`@sigx/vite/resume`: editing a resume module's handler in dev reloads
  the page (#702 phase 7).** Handler symbols are content-hashed, so after
  an edit the rendered page's `data-sigx-on` attributes and the
  already-evaluated registry held the OLD names and the old handlers kept
  running silently. `hotUpdate` now diffs the module's registrations
  (symbols, stamped components and their mode) and sends `full-reload`
  from the client environment when they changed; a markup-only edit keeps
  Vite's in-place HMR. New `pnpm smoke:resume` (CI job `resume-smoke`)
  drives `examples/resume/smoke.mjs` in prod AND dev mode; the plugin
  tests gain a serve-mode describe (the `on*` prop is kept in every
  environment — a guard against ever stripping it).

- **`@sigx/runtime-core`: the JSX base namespace ships in the emitted types
  (#529).** `JSX.Element`, `IntrinsicAttributes` (`key`) and
  `ElementChildrenAttribute` were declared in a hand-written `src/jsx-types.d.ts`
  that `tsc` never copies out of `rootDir`, so `dist/index.d.ts` carried a
  dangling `import './jsx-types.d.ts'` (TS2882 under `skipLibCheck: false`)
  and the namespace never reached a consumer — the emitted `ComponentFactory`
  type names `JSX.IntrinsicAttributes`, which resolved only when
  `@sigx/runtime-dom` happened to be in the program. The declarations now
  live in an emitted `src/jsx-types.ts` module that the root entry imports for
  side effects. `pnpm verify:pack` typechecks its tarball-installed scratch
  app (`jsxImportSource: "@sigx/runtime-core"`, `skipLibCheck: false`) so
  the published types are proven, not assumed.
- **`@sigx/server-renderer`: `getCurrentInstance()` is stable across
  suspensions in a render (#552).** The SSR walk sets the current instance
  around a component's frame and restores it in a `finally` — but the frame
  *suspends* in between (its async loads, a legacy async setup), and the
  driver loops resumed it without saving or restoring the pointer. Anything
  else in the process running at that await — a concurrent `renderToString`,
  a streamed deferred render — left the slot pointing at *its* component, so
  the resumed frame ran its render function against the wrong instance and
  its `finally` then wrote a stale parent back over the live one. A streamed
  deferred render never set the instance at all. The drivers now save the
  slot before every park (the `await`, and the chunk yield to the consumer
  that precedes it in `renderToChunks`) and restore it before re-entering
  the walk (on the throw path too), and the deferred closure re-establishes its
  component's frame. The guarantee is therefore the whole of a component's
  render — `setup()`, the render function that runs once its loads settle,
  an `errorScope` fallback after a rejected one — not only the synchronous
  span of `setup()`. No AsyncLocalStorage, no promise hooks. Still
  unsupported, on the server as in the browser: reading the instance from an
  async continuation of your own (after an `await` inside setup, or from a
  fetcher) — that code runs outside the walk.

- **`docs/seams.md`: the `__SIGX_ASYNC__` consume-once note pointed at
  `@sigx/store`'s old default (#472).** `ssrState` has left the entry in
  place since store 0.11.0 (consume-once is the `scope: 'instance'` opt-in);
  the note now says so, names the peek-then-invalidate pair that implements
  it, and gains the copy-first warning beside the mixed-store one: a pack
  that proxies blob values into reactive state writes its mutations back
  into the blob, and from there into every later seed.

- **`@sigx/vite`: `?url` / `?raw` / `?inline` / `?worker` imports of a
  package subpath export resolve in the dev server again (#655).**
  `import css from '@sigx/zero-basic/css?url'` failed with `Failed to
  resolve import "@sigx/zero-basic/css?url"` on every release since 0.14.0.
  #500 turned the dev `resolve.alias` map from the always-empty object it had
  been into a real one, keyed by specifier string — and Vite matches a string
  alias as `importee === find || importee.startsWith(find + '/')`, then
  prefix-replaces. A query-suffixed subpath matches no key for itself (`?` is
  not `/`), falls through to the bare package key, and is rewritten to
  `…/dist/index.js/css?url`. The pin is now applied from the plugin's
  `resolveId` hook instead (see *Changed*): the import is split into the
  specifier and its `?query` / `#fragment` the way Vite splits it, the
  specifier is looked up, and Vite's own resolver finishes with the postfix
  intact.
- **`@sigx/vite`: a package whose `exports` is a conditional-root object
  (`{ "import": …, "require": … }`, no `.`-keyed subpaths) is pinned by its
  bare name (#655).** Such a manifest used to yield no pin at all — the
  subpath filter found no `.` keys and never fell back to the root entry —
  so a second copy of that package could load unnoticed.

## [0.15.6] — 2026-08-17

### Performance

- **`@sigx/serialize/stringify`: the pure-JSON fast path fires per run, not
  per node (#666).** Output is unchanged — byte-for-byte the two-walk pair's —
  but a large collection of small nodes no longer loses to
  `JSON.stringify(encodeWithHandlers(v, h))`. Each eligible node used to go to
  the native serializer in its own call, so `{ steps: [500 small rows] }`
  meant ~500 native calls joined in JS — measured on a consumer's bench VM as
  *slower* than the two walks it replaced, and one `Date` per row disqualified
  every node outright. Now consecutive eligible array elements ride one native
  call per run, and a row whose only codec hits are built-in scalar-payload
  leaves (`Date`, `BigInt`, `URL`, explicit `undefined`) joins the run via a
  shallow encoded copy. On the bench VM, 7/7 interleaved rounds: the plain
  1 000-row fixture improved **−35%**; the consumer shapes flip from +2.4% /
  +7.5% regressions to wins. Details in `packages/serialize/CHANGELOG.md`.

## [0.15.5] — 2026-08-15

### Added

- **`@sigx/serialize/stringify`: the boundary codec's JSON in one walk
  (#657).** `stringifyWithHandlers(value, handlers)` emits the wire string
  directly instead of `JSON.stringify(encodeWithHandlers(value))`, which walks
  the value twice — once to build a JSON-safe tree, once to turn that tree into
  text and discard it. Every consumer that ultimately wants a string paid for
  the intermediate: a durable actor save encodes and then its storage adapter
  stringifies (signalxjs/actors#227 measured that second walk at **+51%** on
  top of the encode). Output is byte-for-byte what the two-walk pair produced,
  throw for throw, held there by a differential test suite (a branch-by-branch
  corpus plus 2 000 seeded random structures across six handler chains).
  Measured against the raw-JSON floor: 2.54x → 2.43x on 1 000 plain rows,
  2.69x → 2.32x with a registered handler, 2.07x → 1.47x on a 12-deep payload.
  An opt-in subpath, like `/bytes`: the root entry is budgeted at 1 KB and is
  bundled into `@sigx/server/client`'s dependency-free fetch stubs, so a
  server-side emitter must not tax every client bundle — and the root actually
  shrank, 916 B → 909 B.

### Performance

- **`@sigx/server-renderer`: every SSR state blob is serialized in one walk
  (#657).** The emitter behind `__SIGX_ASYNC__`, `__SIGX_BOUNDARIES__`,
  boundary props and the `isSerializable` admission check now rides
  `@sigx/serialize/stringify`. `isSerializable` was the worst of them: it
  built an entire encoded tree purely to find out whether stringify would
  throw, then dropped it. No wire byte changes.

## [0.15.4] — 2026-08-13

### Fixed

- **An array child among siblings keeps one vnode shape at every length
  (#658).** `{list.map(…)}` rendered next to a sibling used to normalize to a
  Comment when empty, the bare item vnode with one item, and a Fragment with
  two or more. Crossing the 1↔2 (or 0↔1) boundary therefore changed the vnode
  type at that child position and the reconciler remounted every item —
  component setups re-ran, state and effects were lost, DOM nodes were
  recreated — while the final DOM *order* still looked correct, which is why
  this stayed invisible. Downstream it could become an unrecoverable hang: an
  overlay outlet whose entry list churned across the boundary remounted the
  open overlay forever (signalxjs/lynx#1051). The array branch now always
  produces a Fragment, so the shape is stable for every length. An array as
  the **sole** child was never affected (it flattens into the parent).

  Observable output changes for inputs that already worked:

  - Client DOM: a one-item array child now renders with the Fragment's
    trailing anchor comment (`<!---->`) after it — one extra comment node.
    Empty arrays keep the same one-comment footprint; 2+ items are unchanged.
  - SSR HTML: an empty array child no longer emits `<!---->`, and two text
    siblings separated only by an empty array now serialize with the standard
    `<!--t-->` adjacency marker between them. One-item and 2+ arrays
    serialize byte-identically to before.

## [0.15.3] — 2026-08-07

### Added

- **`deepTrack` on `@sigx/reactivity/internals` (#651)** — the deep-watch
  traversal the two entries below rebuilt, exported so a caller that needs the
  dirty signal but cannot use `watch` can have it.

  `@sigx/actors` is that caller. It drives the traversal from a bare `effect`
  with a `scheduler`, which parks the re-run so the walk folds once per turn
  boundary instead of once per mutation — and `WatchOptions` offers no
  scheduler. With no seam it carried a **copy** of this function, and while
  this one moved twice that copy stayed on the pre-#641 algorithm: enumerating
  the proxy *and* reading every key back. Measured downstream at ~1.2 ms for a
  single mutating turn over 200-row state, with no subscriber and no write
  anywhere near it (signalxjs/actors#124).

  The traversal is exported rather than the `trackAnyWrite` leaf on purpose. A
  caller given only the leaf has to re-derive `descend`, `shouldNotProxy` and
  the `signal()` materialisation of nested children — all load-bearing, none of
  them exported — and would be free to disagree with `watch(deep)` about what
  counts as a change all over again. `@internal`, and on `/internals`: this is
  a cross-package seam, not public API.

### Changed

- **`watch(deep)` no longer enumerates through the reactive proxy (#641).**
  `Object.keys()` on a proxy costs about **165x** what it costs on the raw
  object — 2036ns against 12.3ns for a three-key object — because V8 validates
  the `ownKeys` trap's result against the target's own property descriptors on
  every call. It is not the trap body, which profiles separately at ~11%; it is
  the proxy protocol, and on a 200-row fixture it was **~68% of an entire
  deep-watch turn**. The traversal now enumerates the raw target and reads each
  key back through the proxy, which subscribes exactly as before.

  Nothing observable changes: the same deps are tracked and the same writes
  notify. The cost scaled with the number of plain **objects** walked, so the
  deeper and wider the watched state, the larger the win; arrays never paid it.

  The one thing enumerating the proxy did that reading keys does not is
  subscribe to the **key-set** dep, without which a newly added key would stop
  notifying. That is now covered by the any-write dep below.

- **A deep watcher subscribes once per object, not once per key (#644).**
  Reaching a per-key dep meant reading every value back through the `get` trap:
  ~1200 reads and ~1600 subscriptions on a 200-row fixture, where one
  subscription per object is 402. Each reactive object now has an optional
  "any write" dep — fired for a changed key, a new key, a deletion, or any
  Map/Set mutation — so the traversal walks raw values and touches the proxy
  exactly once per object, to subscribe.

  The dep is allocated lazily on first subscription, so an object nobody
  deep-watches never creates one and its writes pay a single null check against
  an already-loaded slot.

  Still no observable change: the same writes notify. One edge case that was
  previously unreachable is now covered explicitly — `obj.newKey = undefined` on
  an object whose keys have never been read notifies a deep watcher, where the
  `Object.is` guard would otherwise have compared `undefined` to `undefined` and
  told nobody.

- **The pack-internal `globalThis` seams are now non-enumerable, and the
  server-app config is frozen (#634).** Opening devtools on a sigx page listed
  ten `__SIGX_*` / `$SIGX_*` names; five of those were pack-to-pack wiring
  nobody reads by hand. `docs/seams.md` now splits the registry in two, and the
  descriptor says which is which:

  - **Wire seams stay enumerable** — `__SIGX_ASYNC__`, `__SIGX_BOUNDARIES__`,
    `__SIGX_STREAMING_COMPLETE__`, `$SIGX_REPLACE`, `$SIGX_APPEND`. The server
    writes them with a plain assignment from an emitted `<script>`, so their
    descriptor is fixed by the wire bytes, and they are the page's debuggable
    data cache — the same posture as `__NEXT_DATA__` / `__NUXT__`.
  - **Control seams are non-enumerable** — `__SIGX_TYPE_HANDLERS__`,
    `__SIGX_LIVE_CLIENT__`, `__SIGX_SERVERFN_CODEC__`,
    `__SIGX_SERVERFN_CACHE__`, `__SIGX_SERVERFN_BOUNDARIES__`,
    `__SIGX_SERVERFN_CONTEXT__`, `__SIGX_SERVERFN_SCOPE__`,
    `__SIGX_SERVER_APP__`.

  **No name, wire byte, or contract changed.** A third-party pack that stamps a
  seam with a plain `globalThis.__SIGX_X__ = v` still works, and the assignment
  inherits the existing property's descriptor. This is surface area, not access
  control — a non-enumerable property is still readable by name.

  **`__SIGX_SERVER_APP__` additionally freezes its config**, and that one *is*
  observable. It is a fail-closed control seam carrying `authenticate` and
  `authorize`; replacing the app wholesale already dev-warned, but swapping a
  member in place —
  `globalThis.__SIGX_SERVER_APP__.authorize = () => true` — warned nothing and
  silently failed **open**. It now throws. **What breaks:** code holding the
  result of `resolveServerAppConfig()` (or the object passed to
  `createServerApp`/`stubServerApp`) and mutating it afterwards — most
  plausibly a test suite swapping `authorize` between cases. Re-stamp through
  `stubServerApp` instead. `claimedBases` still accepts `push`; the freeze is
  shallow and the array is pre-seeded before it.

  Also in this change: `__SIGX_STREAMING_COMPLETE__`'s emitted literal was three
  byte-identical copies and is now one `completionScript()` emitter (output
  unchanged), and `docs/seams.md` gained rows for `$SIGX_REPLACE` /
  `$SIGX_APPEND` — server-written, browser-executed globals that had no
  registry entry at all — plus corrections to six stale or wrong rows.

## [0.15.2] — 2026-08-05

### Fixed

- **The pipeline accessors were unreachable on workerd (#630/#631).**
  `serverFeature`, `principal`, `requirePrincipal`, `setPrincipal` and
  `requireAuthenticated` shipped in 0.15.1 on the package root only. The
  root carries a `browser` condition, and `wrangler` bundles Workers with
  that condition — so a Cloudflare deployment resolved the stubs and threw
  *"serverFeature() reached the browser unextracted"* at runtime, **on a
  genuine server**. They are now re-exported from `@sigx/server/server`,
  which has no `browser` branch, for packs whose runtime is server-only
  everywhere (`@sigx/actors` on Durable Objects is the case that surfaced
  it). The root exports are unchanged: an app's own `*.server.ts` files are
  extracted by the build and never reach a client bundle, so the root stays
  the right door for user code.

## [0.15.1] — 2026-08-04

### Added

- **`ServerFeatureContext` — the endpoint-family seam, promoted
  (rfc-server-v4 §3.2, #625/#626).** §3.2 held this internal until a second
  endpoint family shipped, "with the shape recorded now so that feature does
  not get to invent it"; `@sigx/actors` (§7) is that feature. It is the
  pipeline an endpoint family other than `serverFns` runs so the two cannot
  drift apart on the auth path: `prelude` (middleware → authenticate →
  identity gate) and `enter` (the same, from a raw `Request`), `authorize`
  (phase B, carrying `op.resource` for per-instance policies), plus the
  app's `posture`, its `principalCodec`, and `claimBase`. Reached as
  `serverFeature()` from `@sigx/server`, or `app.feature()` from a
  `ServerApp` — both resolve `__SIGX_SERVER_APP__` per call, so a feature
  can hold one at module scope and a call site with no platform value in
  scope still runs the whole pipeline. Fail-closed throughout: they are the
  same functions the serverFn path runs, not a second implementation.
  `EndpointPosture` is now re-exported from the package root.

### Fixed

- **Mount bases are claimed on the app that owns them (#626).** Base
  claiming resolved the *stamped* app, so a mount on a stale `ServerApp`
  handle — dev HMR having re-evaluated the server-app module and stamped a
  newer app — recorded against the live app's registry instead of its own,
  which both invents overlaps against a stranger's bases and loses track of
  its own (#543). `createServerApp` now claims against the config it
  captured; the feature seam keeps resolving per call, which is what it
  means.

## [0.15.0] — 2026-08-04

### Changed

- **BREAKING — `@sigx/vite`: `requireGuards` is `requireAuthorization`, and
  the gate is sharpened (rfc-server-v4 §5, #607/#611, phase 3 of 4).** The
  gate's question upgrades from "did you declare a chain?" to "is this
  function's access decided?": a `serverFn`/`serverStream` passes with an
  `authorize:` declaration, the literal `allowAnonymous: true`, or a
  configured `sigxServer({ serverApp })` (the app default decides undeclared
  functions, fail-closed at runtime). The transitional pre-v4 acceptance
  (`use:` keys, `unguarded: true`, `serverFnPreset`-derived calls) is
  deleted, along with all `serverFnPreset` build machinery (call scanning,
  hash-seed mixing, the exported-preset warning) and the now-inert
  `__sigxGuardChecked`/`__SIGX_GUARDS_CHECKED__` stamp emission — the
  fail-closed runtime closed the gap they mitigated. `docs/seams.md` gains
  the fail-closed control seam class and the `__SIGX_SERVER_APP__` row; the
  `__SIGX_GUARDS_CHECKED__` row retires.

### Added

- **`@sigx/server`: `createServerApp` — the server platform value
  (rfc-server-v4 §3, #607/#610, phase 2 of 4).** App-wide pipeline +
  endpoint posture + principal codec in one user-owned value;
  `app.serverFns(mount)` hands back plain handlers (routing stays in the
  entry — `matchesServerFn` remains the predicate); mounts claim base
  namespaces with a boot throw on overlap; posture is inherited by every
  mount and bare `handleServerFnRequest` call, explicit values winning.
  Plus `authorizeBoundary` — per-boundary refresh authorization under the
  request's principal, closing rfc-server §6.3's client-supplied-props gap.
  `@sigx/vite` gains `sigxServer({ serverApp: '/src/server-app.ts' })`:
  dev loads it eagerly through the SSR module runner and re-evaluates it
  after edits; production builds inject one side-effect import at the top
  of `virtual:sigx-server-fns` (pulled forward from #611 so dev never loses
  its app-wide hook mid-migration).

### Changed

- **BREAKING — `@sigx/server`: the endpoint `guard` option is removed
  (rfc-server-v4 §3.1, #610)**, and `@sigx/vite`'s dev `guard`
  module-specifier with it. App middleware runs at the same pre-decode slot
  and additionally reaches in-process calls; wire-only behavior is a
  `fn.transport !== 'wire'` check in the middleware body.

- **BREAKING — `@sigx/server`: the guard system splits into middleware /
  authentication / authorization, and the runtime is fail-closed
  (rfc-server-v4 §1–§2, #607/#609, phase 1 of 4).** `use:` /
  `unguarded: true` / `serverFnPreset` are removed: authorization is
  `authorize: (principal, rq, op) => boolean` (run AFTER `input` validation,
  strict-`true`-to-allow), the deliberate open surface is the literal
  `allowAnonymous: true` (middleware + authentication still run for it — it
  waives only the identity gate), and cross-cutting work is app `middleware`.
  A function that declares nothing now **denies 401 on every transport**
  unless an app default admits it — app config resolves through the
  fail-closed `__SIGX_SERVER_APP__` seam, whose miss can only ever remove
  permission. `ServerFnInfo` gains `transport: 'wire' | 'in-process'`,
  retiring the `symbol === ''` discriminator contract; `ServerFnGuard` is
  replaced by `ServerMiddleware` + `ServerPolicy`; `principal` /
  `requirePrincipal` / `setPrincipal` / `requireAuthenticated` are new on
  `@sigx/server`, and `@sigx/server/testing` gains
  `createTestServerFnContext(init, { principal })` + `stubServerApp`. The
  `__sigxGuardChecked`/`__SIGX_GUARDS_CHECKED__` machinery is deleted — the
  fail-closed runtime closes rfc-server-v3 §1.5's unanalyzed-module gap it
  existed to mitigate. The old→new observable table, per input shape, is in
  `packages/server/CHANGELOG.md`; **the migration guide — including the
  three-cut recipe for a conflated pre-v4 guard — is
  [`docs/migrations/0.15-guard-split.md`](docs/migrations/0.15-guard-split.md)**;
  `createServerApp` (the platform value and mounts) lands in phase 2 (#610),
  the sharpened `requireAuthorization` build gate in phase 3 (#611).

### Added

- **`@sigx/vite`: the server-fn registry exports the mount path it baked
  (#563).** `virtual:sigx-server-fns` now carries `serverFnBase` beside
  `serverFns`, so an entry stops repeating a value it cannot see:

  ```js
  import { serverFns, serverFnBase } from 'virtual:sigx-server-fns';
  if (matchesServerFn(request, serverFnBase)) {
      return handleServerFnRequest(request, { base: serverFnBase, resolve: … });
  }
  ```

  `sigxServer({ base })` configured the plugin and nothing propagated it into
  the app's entry, where `matchesServerFn(request)` and the handler each
  defaulted to `/_sigx/fn` independently — so a moved mount routed nothing, as
  a 404 through the document handler with nothing to point at. Since #543 made
  `base` load-bearing for symbol extraction (everything after it *is* the
  symbol), a base wrong only in PART is worse than a miss: it slices the symbol
  at the wrong offset. Additive — `serverFns` is untouched and every existing
  entry keeps working.

  Two guard rails came with it: the plugin warns at build time when a
  non-default `base` is configured and an entry still calls
  `matchesServerFn(request)` with no base, and the handler `__DEV__`-warns
  beside the 404 it already returned for a path its base does not describe.
  `AdapterGenerateContext` gains `serverFnBase` so a platform whose routing
  table is generated can route the real path — which fixes `@sigx/vercel`
  below.

- **`@sigx/vite/client` — ambient types for the generated `virtual:*` modules
  (#562).** There were none, so every app hand-wrote `declare module` blocks
  for `virtual:sigx-app`, `virtual:sigx-manifests`, `virtual:sigx-server-fns`,
  `virtual:sigx-islands` and `virtual:sigx-resume/entry` — and the three copies
  in this repo's own examples had already drifted apart, two of them typing a
  pack manifest as `unknown` that the third typed properly. One reference line
  replaces all of it:

  ```ts
  /// <reference types="@sigx/vite/client" />
  ```

  The two pack manifests type themselves from the packs actually installed:
  `@sigx/ssr-islands` and `@sigx/resume` each register their manifest type into
  a `SigxPackManifests` registry the moment the pack is imported, so
  `islandsManifest` / `resumeManifest` arrive fully typed when their pack is
  present and `unknown | undefined` when it is not — which is what the value is
  anyway. `@sigx/vite/client` never imports either pack, because both are
  optional peers and an app with only one installed must still type-check; the
  registration mechanism is the zero-import one the `client:*` attribute types
  already use (#481/#482 having removed the type-only subpath as an
  anti-pattern).

### Changed

- **`slot=` on a COMPONENT child no longer routes it into a named slot
  (#588).** The slot extractor matched *any* object vnode carrying
  `props.slot` — a duck-check written for host elements (the HTML `slot`
  attribute) that component vnodes satisfied by accident, from the first
  commit. The JSX types have always rejected `slot=` on a component, so the
  routing was reachable only through a cast (or from untyped JS), was never
  documented, and had no typed contract to grow one from — the typed way to
  fill a named slot with a component is the `slots` prop, which *is* checked
  against the consumer's declared slots. Old vs new, per child shape:
  `<div slot="header">` (host element) routes exactly as before; a Fragment
  child with `slot=` routes as before; a function child never routed and
  still doesn't; a **component** child with `slot=` used to fill the named
  slot and now renders in the **default** slot, with `slot` reaching the
  component as an ordinary (undeclared) prop and a `__DEV__` warning
  pointing at `slots={{ … }}`. The pattern that breaks is
  `<Card>{/* via cast */}<Chip slot="badge"/></Card>` — move the fill to
  `<Card slots={{ badge: () => <Chip/> }}>`. The predicate now lives in one
  shared helper (`namedSlotFor`, `sigx/internals`) used by both the client
  extractor and the server renderer, so the two sides cannot drift.

- **BREAKING: `@sigx/server`: declaring `cache` + `invalidates`, or
  `form` + `cache`, is now a definition-time error (#567).** Both pairs used to
  dev-warn and stay callable, and the endpoint then resolved the contradiction
  silently — a GET answer never carries `$cache.invalidates`, and with no
  patterns the §6.3 boundary refresh never ran either. The production symptom
  was stale caches and dead refresh with no signal at any layer. They now throw
  from `serverFn()` in dev **and** production, like the two neighbours that
  already did. What breaks in practice is programmatically composed options
  (`serverFn({ ...sharedReadOptions, invalidates })`), which now fail at server
  boot instead of shipping a read whose invalidations did nothing. Details and
  the fix in `packages/server/CHANGELOG.md`.

- **`@sigx/server` / `@sigx/serialize`: the wire codec is bounded and runs
  after the guard (#559).** Encode and revive refuse values nesting deeper
  than 256 levels instead of overflowing the stack on attacker-typable
  wire JSON; shared plain subtrees encode once instead of once per path
  (wire text byte-for-byte unchanged); and the endpoint revives arguments
  AFTER `guard` runs, so nothing executes codec work — built-in or
  app-registered — for an unvetted request. Details and the observable
  edges in the two package changelogs.
- **BREAKING: `AsyncState` is a discriminated union, and `value`/`hasValue`
  survive errors (#578; supersedes #485's `hasValue` as shipped in this
  cycle).** Two changes with one root: presence was split across a visible
  channel (`hasValue`, #485) and a hidden one (the `STALE` symbol + the
  error arm's positional `stale: T | null`), and the hidden one still
  conflated a legitimate `null` with "no value" — `all()`'s combined stale
  died on one legit-null member, and each new pack surface grew its own
  presence boolean to compensate (`hasPreviousData`, the proposed
  `hasStale`).

  Now: `value` is *the best data the cell has* under one rule — kept across
  same-key `refresh()` **and across a failed fetch**, cleared on key change
  — and `AsyncState<T>` is a tagged union
  (`AsyncIdle | AsyncPending | AsyncReady | AsyncRefreshing | AsyncErrored`),
  so `if (q.hasValue) q.value // T` and `if (q.state === 'ready') q.value // T`
  narrow with no cast; the `'errored'` member genuinely splits on
  `hasValue`. `match` still renders the error arm on every `'errored'`
  (no fallback to `ready`), and its error arm is now
  `error?: (e, ctx: { retry } & ({ value: T; hasValue: true } | { value: null; hasValue: false })) => R`.
  The hidden stale channel is deleted outright. `AsyncAction` gets the same
  union treatment and gains `hasValue`; `AsyncStateName` is finally
  exported.

  Old → new observable value, per input shape that already existed:

  | shape | before | after |
  |---|---|---|
  | errored after a success: `.value` / `.hasValue` | `null` / `false` | **last-good `T` / `true`** |
  | errored, never succeeded | `null` / `false` | `null` / `false` (unchanged) |
  | error arm 2nd/3rd params | `(retry, stale)` positional | **`ctx` object** — `ctx.retry`, `ctx.value`, `ctx.hasValue` |
  | retry from errored-after-success | `'pending'` (skeleton flash over kept content) | **`'refreshing'`** |
  | `all()` combined value with a legit-`null` member | last-good combination `null` | combines; `hasValue` true |
  | cache `keepPreviousData`, empty entry not in flight | `'pending'` with data shown and `loading === true` | **`'refreshing'`**, `loading === false` |
  | `interface X extends AsyncState<T>` | compiled | **compile error** — intersect instead: `type X<T> = AsyncState<T> & {...}` |

  Breaking userland patterns, by name:

  - `q.error && !q.value` (or any `errored ⇒ value === null` guard) — an
    errored cell that once had data now holds it; content next to an error
    banner stays on screen instead of blanking. That is the intended SWR
    posture; blank deliberately with the state check `q.state === 'errored'`.
  - `error: (e, retry, stale) => …` — destructure instead:
    `error: (e, { retry }) => …`; the last-good is `ctx.value`/`ctx.hasValue`
    (a legit-null last-good finally reads as present).
  - Engine packs (§7): implement the wide `AsyncStateImpl<T>` (internals)
    and return it `as AsyncState<T>`; `matchAsyncState` dev-warns when a
    producer's state/presence combination lies. Packs extending the state
    shape switch from `extends` to an intersection; members meant to exist
    on every state augment `AsyncStateBase<T>` (how `@sigx/cache`'s
    `invalidate?`/`mutate?` now land).

- **`@sigx/server`: `origin: 'verify-when-present'` no longer admits
  Origin-less FORM posts (#556).** The relaxation's safety rests on the JSON
  content-type CSRF layer, which a `form: true` target deliberately gives
  up — the combination silently reopened classic CSRF for those functions.
  An Origin-less form POST is now `403` under every policy short of
  `origin: false` (the explicit public-endpoint escape hatch); JSON-path
  behavior and form POSTs carrying a matching `Origin` are unchanged. The
  broken pattern and migration are in `packages/server/CHANGELOG.md`.

- **BREAKING (wire): server-function request URLs no longer percent-encode
  (#355).** `%40acme%2Fapi%2Fsrc%2Fcart.server.ts%23addToCart` was the route you
  saw in a network tab; it is now `@acme/api/src/cart.server.ts/addToCart`. A
  stable symbol's separator changed from `#` to `/` and encoding is per segment,
  so the path reads as the id does — `serverFn({ id: 'cart/add' })` finally
  serves `/_sigx/fn/cart/add`. Cache-marked GET reads carry scalar arguments as
  named params too (`?a0=shoes`, not `?args=%5B%22shoes%22%5D`). Shipped with no
  compatibility path: `role: 'client'` native builds and long-cached pages with
  a stamped `<form action>` 404 until rebuilt or re-rendered. Details, and the
  `ServerFnRequestOptions.base` addition a custom-base deployment now needs, in
  `packages/server/CHANGELOG.md`.

- **BREAKING (types): a slot fill is now checked against the slot it fills
  (#536).** A slot declaration described the contract and nothing enforced it,
  on either side:

  - `children` on a component was `any`, so a fill could expect scoped props the
    slot never declares. `<Comp>{({ active }) => …}</Comp>` compiled against
    `Define.Slot<'default'>` — a slot with no scoped props at all.
  - `SlotsObject` intersected an untyped zero-argument `default?: () =>
    JSXElement[]` with the declared slot. `DefaultSlot & ((props: P) => …)` is
    callable **both** ways, so `slots.default?.()` compiled on a slot whose
    props were declared, and the fill was handed nothing.

  Together those are exactly the bug #534 fixed at runtime: a fill destructuring
  `{ active }` on an undeclared-props slot, invoked with no argument. Both
  mistakes are now compile errors, so the crash is unreachable rather than
  merely survivable.

  What this breaks, and the fix in each case:

  - a fill expecting props the slot does not declare → declare them:
    `Define.Slot<'default', { active: boolean }>`
  - `slots.default?.()` on a slot that declares props → pass them:
    `slots.default?.(props)`

  The payoff for correct code is that an **unannotated fill parameter is now
  inferred** from the declaration — `<Comp>{(p) => …}</Comp>` types `p` with no
  annotation and no cast.

  Element and function children still mix freely in one default slot, so the
  content type admits arrays holding both. A component that declares **no**
  `default` slot keeps `children?: any`: children are legal without a
  declaration and there is nothing to check them against, so declaring the slot
  is what buys the checking.

- **`@sigx/runtime-core`: reading a slot of ordinary element children is a
  plain copy again (#534).** #476's render-prop support walked the child array
  on *every* slot read, testing each item for a function — the right work for
  the rare slot holding one and pure overhead for every other slot read in
  every app. The child scan now records whether a function is present, so the
  walk happens only when there is something to invoke. Measured in-process
  against the walk it replaces (best of 5, arms interleaved): 1.5x a plain copy
  at one child, 1.8x at three, 2.4x at ten, 8.6x at a hundred. A slot read also
  pays a fixed cost the walk is not part of — the proxy trap, the presence
  check, the version-signal read — so the end-to-end gain per read is smaller
  than those ratios and grows with child count. A named slot cannot hold a
  function child at all — a function never satisfies the `slot`-prop test that
  routes a child there — so that path is now simply a copy. New `slots`
  micro-bench suite, with `list.slice()` as its floor.

  The render-prop path pays slightly for the shared funnel: every fill result
  now goes through the same normalisation, which allocates one array per
  function child. That buys a single invocation path for both renderers and
  both provision forms, which is what keeps them from drifting again.

### Fixed

- **`@sigx/vite`: the build now warns when a non-callable server-module export
  reaches the client bundle (#565).** `export const MAX = 10` from a
  `*.server.ts` becomes `__serverOnly("MAX", …)` — a throwing *function* that
  TypeScript still types `number`, so `MAX + 1` is a silent `NaN` and only a
  CALL would throw; `export class Db {}` gets `new Db()` failing with "is not a
  constructor" instead of the stub's message. The extractor now records exports
  whose declaration is provably not callable (literal, template, object/array
  literal, class) — never a `const x = makeThing()`, an identifier or a
  re-export, where a false alarm would cost more than a miss — and the plugin
  emits them only in the CLIENT transform, i.e. only for modules the browser
  build actually pulls in, so a constant shared between server modules stays
  quiet.

  Also `@sigx/serialize` and `@sigx/server`: a dev warning naming the property
  path of any value the boundary codec cannot carry, and `__sigxKey` is now a
  string in every environment. Details in each package's changelog.

- **Every platform entry but Node lost single-flight boundary refresh
  (#564).** The `renderBoundaries` option (rfc-server §6.3) was wired in
  exactly two places — `examples/resume/server.mjs` and the dev plugin's
  `sigxServer({ renderBoundaries })`. The Cloudflare, Vercel, Netlify, Deno and
  Bun entries all called `handleServerFnRequest(request, { resolve })` without
  it, so on every deployed edge tier a mutation's response carried no fresh
  boundary HTML: the page still converged, through a second `$cache` round trip
  that also loaded the component chunk — precisely the trip and the chunk §6.3
  exists to remove.

  Nothing failed, which is why it shipped: the option is optional, the endpoint
  skips the whole `$boundaries` block when it is absent, and the deploy smokes
  only asserted a 200 with `data`. They now send a real `$boundaries` sidecar
  and assert the refreshed HTML end to end on all six tiers — with the
  descriptor read out of the document's own boundary table rather than
  hand-written, so it cannot drift from what a browser sends. The three
  adapters' commented mount blocks carry the option too, and
  `docs/rfc-deploy.md` §4.1 — the block those entries are copied from — shows
  it.

- **`@sigx/vercel`: the generated server-fn route was hardcoded to
  `/_sigx/fn` (#563).** `.vercel/output/config.json` is a generation contract —
  rewritten every build — so an app that moved its mount with
  `sigxServer({ base })` had no user-side fix: the route that must precede the
  filesystem handle pointed at a path the app does not serve. The prefix now
  comes from the build (`AdapterGenerateContext.serverFnBase`) and is
  regex-escaped, since `src` is a pattern and a base like `/api.v1/fn` must not
  also match `/apiXv1/fn`. Cloudflare and Netlify were unaffected — their
  functions see every path.

- **`@sigx/server` / `@sigx/serialize`: the `__proto__` defense moved into
  the codec; `constructor`/`prototype` round-trip as data (#560, #548).**
  Revive itself now drops an own `__proto__` key (previously a silent
  prototype swap held off only by caller pre-filters), the wire filters
  narrowed from three keys to the one that is dangerous, and every drop
  dev-warns. A payload with a `constructor` or `prototype` data key no
  longer silently loses it in either direction. Details in the two package
  changelogs.

- **`@sigx/runtime-core`: removing the children (or slots) prop on patch now
  clears the slot content (#586).** `cond ? <Wrap>content</Wrap> : <Wrap />`
  left the stale fill mounted forever: the patch path updated slot state only
  when the new vnode *carried* a `children`/`slots` key, so the fully-absent
  form — unlike the `children: null` form — skipped the update and the version
  bump entirely. An absent key now reads as "no slot content", the old fill
  unmounts, and the consumer's `?? fallback` renders. The static-slot-content
  elision (#66) is untouched: both-absent still compares equal and skips the
  bump.

- **`@sigx/server-renderer`: the `<!--t-->` text-boundary marker survives
  Fragment and render-result-array boundaries, so slot content hydrates
  without doubling its text (#575).** The marker was a loop-local decision in
  the host-element child walks, and slot content always sits one level
  deeper: a slot call among siblings — `<button><Icon/>{slots.default?.()}
  </button>` — or a fill returning `<>…</>` (or an array) is wrapped in an
  anonymous Fragment, which hid its texts from the loop. The browser then
  merged `static {dynamic}` into one DOM text node and hydration *appended*
  the dynamic half instead of adopting it — the string rendered twice after
  the first update, with no warning. (A slot call that was the *sole* child
  spread flat and worked, which is why the bug looked intermittent.) Text
  adjacency is now walk state threaded through Fragments and component
  recursion, so the marker lands wherever two texts truly touch — including
  a component whose output *begins* with bare text after a text sibling,
  which merged the same way (components only emit a trailing anchor). An
  empty Fragment between two texts correctly preserves their adjacency.

  In dev, hydration now warns when a non-empty text VNode finds no text node
  to adopt — the silent append was the only signal this class of mismatch
  gave, and a doubled short label is easy to miss.

- **`@sigx/server-renderer`: a deferred stream render whose result is a raw
  array emitted an empty `$SIGX_REPLACE` payload (#581).** The walker has no
  branch for a bare array, so a streamed async component returning
  `['x: ', data.value]` replaced its placeholder with nothing. Raw arrays
  are now wrapped in a synthetic Fragment before the walk; `<Defer>`'s
  deferred render also rides one walk instead of one per item, so
  `<!--t-->` adjacency between its items is tracked (the `$SIGX_REPLACE`
  client parses via `template.innerHTML`, which merges adjacent text exactly
  like the main document parse).

- **`@sigx/runtime-core`: a component render result given as a raw array
  crashed on its first patch (#581).** `normalizeSubTree` wrapped the array
  in a Fragment but kept raw string/number items, and the patch path
  re-parents every Fragment child — `TypeError: Cannot create property
  'parent' on string`. Array results now get the same item normalization as
  a JSX child array: strings/numbers become Text VNodes, falsy items become
  Comment placeholders so positional diffing keeps its indices.

- **`@sigx/vite`: the dev server-function endpoint ignored `maxUrlBytes`,
  `onError` and `timeoutMs` (#561).** `sigxServer()` mounts the RPC endpoint in
  dev, and it built the handler's options from a hand-picked list of five —
  while `SigxServerOptions` did not even *declare* the other three, so they
  could not be spelled. A GET read tuned with `maxUrlBytes: 32_000` still 414'd
  at the 8 KiB default under `vite dev`, and a `timeoutMs`/`onError` configured
  for production simply did not apply: dev and prod disagreed about the request
  policy, silently.

  This is the same defect #547 fixed one layer down, in the layer #547's own
  commit message named as the next victim — a hand-written subset kept in sync
  by hand with an interface the package does not own, with nothing enforcing
  it. `SigxServerOptions` now **extends** `ServerFnRequestOptions` (omitting
  the four names the plugin owns: `resolve`, `base`, and the `guard` /
  `renderBoundaries` module *specifiers*) and the middleware forwards by
  spread, so an option added to the endpoint is reachable in dev the day it
  ships. The regression test drives the middleware's handler over a real
  socket — the existing coverage captured that handler and threw it away,
  which is exactly why this survived.

- **`@sigx/server` / `@sigx/vite`: a throwing `resolve()` escaped the
  server-function endpoint; prototype-key symbols hit the plain-object
  registry (#555).** A rejecting symbol resolution (the prod registry's lazy
  `import()`, dev's `ssrLoadModule`) used to leave `handleServerFnRequest`
  with no masking, no `onError`, and no structured envelope — now it is the
  standard masked failure, and a body stream erroring mid-read is a
  structured 400. The generated `virtual:sigx-server-fns` registry now has a
  null prototype with computed keys, so `serverFns['__proto__']` is
  `undefined` rather than `Object.prototype` — existing entry files using
  `serverFns[symbol]?.() ?? null` are safe unchanged. Details in
  `packages/server/CHANGELOG.md`.

- **`@sigx/runtime-core` / `@sigx/server-renderer`: a scoped slot invoked with
  no props hands its fill `{}`, not `undefined` (#534).** `slots.default?.()`
  used to invoke a function child with `undefined`, so the idiomatic fill —
  `({ active }) => …`, the shape every scoped-slot example uses — threw
  `Cannot destructure property 'active' of 'undefined'`. And invoking the
  accessor with no argument is the shape of every consumer written before
  0.14.0, when there were no scoped props to pass, so the two idioms combined
  into a hard crash. A fill now receives an empty object and each declared prop
  reads as `undefined` — what a prop the parent didn't pass does everywhere
  else. Applies to both provision forms (a function child and a `slots`-prop
  fill) and both renderers, which now share one invocation funnel so they
  cannot drift.

  In dev, a fill that declares a parameter while the accessor was invoked
  without props warns and names the slot, instead of failing silently.

- **`@sigx/server-renderer`: a `slots`-prop fill's result is normalised on the
  server as it is on the client (#534).** The server installed the fill raw
  while the client wrapped its result, so a fill returning a single vnode
  handed the component `[vnode]` on the client and `vnode` on the server —
  observable to any component that inspects what its slot returned.

### Removed

- **`@sigx/runtime-core`: the never-active AsyncLocalStorage request scope
  (#549).** `async-context.ts` advertised per-request isolation for the
  current-component pointer. It never provided any, in any shipped build:
  it acquired the storage with a bare `require('node:async_hooks')` in an ESM
  package, which the bundler resolves to its browser-external stub
  (`module.exports = {}`), so the storage was permanently `null` — and nothing
  ever called `runInRequestScope` to enter it regardless. `getCurrentInstance()`
  has always read a module-level slot; that slot is now the only
  implementation, and the file, the twin it was `??`-merged with in
  `component-lifecycle.ts`, and its unit test are gone.

  **Nothing observable changes** — this is what already ran. The unit test
  asserted `hasRequestIsolation() === true` and passed only because Vitest's
  transform supplies a working `require`, which is why CI never caught the
  divergence.

  Dropped from the (semver-exempt) `sigx/internals` and
  `@sigx/runtime-core/internals` surface: **`runInRequestScope`** and
  **`hasRequestIsolation`**. Neither had a caller in this repo. An out-of-repo
  importer replaces `runInRequestScope(fn)` with `fn()` and
  `hasRequestIsolation()` with `false` — that is what they did.

  Not fixed by making the `require` work: constructing and entering an
  `AsyncLocalStorage` even once arms Node's promise hooks process-wide and
  permanently (#544 measured five awaits going 367 ns → 861 ns afterwards),
  which is a steep price for carrying a component pointer. Per-request
  isolation on the server is — and has always actually been — the `SSRContext`
  object, threaded explicitly through the render walk.

## [0.14.0] — 2026-07-29

### Added

- **`mergeProps` — compose props from several sources (#525).** Forwarding a
  component's leftover props onto its root element is plain JS
  (`const { color, ...rest } = ctx.props;` then `<button {...rest} />`).
  *Combining* two sources is not: a JSX spread is lowered by the compiler into
  a single object literal before the runtime sees it, so
  `<button {...rest} {...bag} />` lets later keys clobber earlier ones. If the
  consumer and the component both set `class`, one is lost — same for
  `onClick`, and `onClick` vs `onclick` land in the same DOM listener slot.

  `mergeProps(...sources)` combines the four kinds of key that must not
  overwrite: `class`/`className` concatenate into one slot, `style` merges into
  an object (string sources parsed), `on*` handlers chain in source order and
  are **grouped by the event they resolve to** so two spellings become one
  entry, and `ref`s chain. Everything else follows exact spread semantics —
  the last source with the key wins, including an explicit `undefined`. It is
  not a defaults helper.

  Sources may be objects or zero-arg thunks; the result resolves on read, so
  thunks stay reactive. Call it **once in setup** — the derived `ref` and
  chained handlers are identity-cached, which a per-render call throws away:

  ```tsx
  const merged = mergeProps(
      () => { const { variant: _v, ...rest } = ctx.props; return rest; },
      () => ({ class: 'btn', onClick: onActivate })
  );
  return () => <button {...merged}>{slots.default?.()}</button>;
  ```

  Chaining cannot express *swallow*: a component that gates a consumer handler
  (dropping `onClick` while disabled) keeps destructuring it out and calling it
  itself.

- **`Define.Attrs` — a component opts into accepting host attributes
  (#525).** Intersect it into a props type to declare that the component
  forwards leftover props to an element, and it gains `id`, `class`, `style`,
  `title`, `role`, `tabIndex`, the other global HTML attributes, the
  `data-*`/`aria-*` patterns, and camelCase DOM event handlers.
  `Define.WithAttrs<TOwn>` is the form for a component that declares a prop of
  its own with a colliding name — the component's declaration wins.

  The platform fills the set by augmenting the new `ComponentAttributes`
  interface, so `@sigx/runtime-core` keeps no dependency on a renderer.
  Deliberately **universal attributes only**: per-tag names (`size`, `type`,
  `value`, `disabled`, `name`, `placeholder`, …) are exactly what real
  components declare as domain props, so they stay part of each component's own
  contract.

- **`@sigx/reactivity`: a reactive object's KEY SET is now a dependency
  (#521).** Enumerating a reactive object inside an effect or computed —
  `Object.keys()`, `for…in`, object spread, rest destructuring — additionally
  subscribes to its key set, so a key appearing or disappearing re-runs the
  reader. The subscription is on top of the per-key ones: `Object.keys()` reads
  no values and depends on the key set alone, while a spread copies every value
  and so still re-runs when one of them changes.
  `'x' in state` subscribes to the same per-key dep a read of `state.x` would,
  so presence and value agree. Previously only per-key reads were tracked, and
  the framework was inconsistent with itself: `ITERATION_KEY` already existed
  and Map/Set iteration and `.size` were already reactive, while plain objects
  were not.

  Implemented as `ownKeys` and `has` traps on the object proxy. Neither trap is
  invoked by `state.foo`, so plain property access is unaffected; the only
  added work on the write path is one `hasOwnProperty` probe, and only once
  something has subscribed. Arrays key on `length` rather than on an iteration
  dep, since an index write already triggers `length`. Collections keep their
  own tracking in `collections.ts`.

  **Behaviour change to be aware of:** an existing effect that enumerates
  reactive state will now re-run in cases where it previously did not. That is
  the point of the fix, but it is observable — a reader that enumerated state
  purely for a side effect will run more often than before. In particular,
  adding keys one at a time to an object something enumerates now costs one
  re-run per key, so bulk key insertion is quadratic unless wrapped in
  `batch()`:

  ```tsx
  batch(() => { for (const [k, v] of entries) state[k] = v; });   // one re-run
  ```
- **`@sigx/server` / `@sigx/vite`: forgetting a guard is now a build error
  (#489).** `sigxServer({ requireGuards })` — **on by default** — requires
  every extracted `serverFn` and `serverStream` to be preset-derived, declare
  `use`, or declare `unguarded: true`. A bare one fails the build naming all
  three remedies, with file and line; `'warn'` lists them without failing and
  `false` opts out. This is what turns "a chain that runs on every transport"
  from a mechanism into a guarantee: runtime cannot check it without a seam
  whose miss would be fail-open, so the build does. `serverStream` gains an
  options form (`use`, `unguarded`; no `input`) because it needed somewhere to
  declare — which also gives streams a first-class `use:` chain. Declaring
  `unguarded` on a preset-derived function throws at definition time. Honest
  limits: the check verifies declaration, not correctness, and a module outside
  `include`/`scan` is never analyzed — so the build marks what it checked and
  dev warns on an unstamped call, making absence the alarm rather than a false
  pass. `examples/resume`'s six functions now declare `unguarded: true`.

- **`@sigx/server`: `perRequest` — one value per request, typed without a cast
  (#494).** An in-process call got a fresh `rq.locals` every time, so work
  derived from the request was redone by every function that needed it — a page
  with five SSR-enabled cells decoded the same session five times.
  `perRequest(setup)` returns an accessor taking `rq`; the value is computed at
  most once per request/render and shared by every guard, handler and nested
  in-process call in that flow. Memoized promise included (a guard and a
  handler racing on first touch share one in-flight decode), sticky on failure
  for that request, and it throws on self-reference. Values compose by calling
  each other, with no composition API. **Behaviour change that makes it
  possible**: the request scope now stores `{ request, locals }` rather than a
  bare `Request`, so `rq.locals` is a per-request store rather than a per-call
  scratchpad — which is what the wire path already did. No disposal in v1, and
  no new `globalThis` seam.

- **`@sigx/server` / `@sigx/vite`: `serverFnPreset` — shared per-module
  middleware (#398).** A `use:` chain is the only mechanism that runs on every
  transport, so app-wide auth was a line repeated on every server function.
  `serverFnPreset({ use })` returns `serverFn`'s exact overloads bound to that
  chain, plus `preset.stream` for `serverStream`; the policy lives in one
  shared guard array and each server module spends one line. Preset guards run
  first; the array is copied at definition; a preset carries `use` and nothing
  else. Same-module only — exporting one is a build warning and using one in a
  component file is a build error, both naming the remedy. Editing the shared
  chain re-mints the hashed symbols derived from it (stable symbols never
  move); a plain function's symbol is byte-identical to before, pinned by a
  literal in the tests. Two live bugs fixed alongside it: an SSR-time
  `serverStream` ran **no** middleware, and the direct form had no middleware
  seam at all. New build warning: a spread in a `serverFn({...})` options
  literal hides `id`/`cache`/`invalidates`/`form` from the static readers,
  which silently disables single-flight boundary refresh.

- **`@sigx/vite/assets` — `collectAssets` without the `node:` graph (#486).**
  The manifest → `DocumentOptions.assets` resolver is a pure function, but it
  shared a module with the dev request handler, whose top level imports
  `node:fs/promises` and `node:path`. A workerd/edge entry that wanted
  per-route asset resolution could not import it at all, and the only way to
  ship was to hand-port the function into the app. The pure half now lives on
  its own entry that imports nothing, and its one `process.env` read is
  `typeof`-guarded (workerd has no `process`). `@sigx/vite/ssr` re-exports it,
  so every existing import is unchanged. A test pins the entry's import list —
  in the source *and* in the built dist — to empty.

- **`@sigx/runtime-core` / `@sigx/server-renderer`**: a **function passed as children** is now invoked as a scoped slot — `<Comp>{(p) => <span>{p.greeting}</span>}</Comp>` calls the function with the slot's scoped props, identical output to the `slots={{ default: (p) => … }}` prop form (#476). Previously a bare function child was dropped as an empty node; only functions provided via the `slots` prop received scoped props. **This also changes what an existing consumer of the slot accessor observes — see the breaking note under Changed below (#534).** Function items in the extracted default/named children arrays are invoked once per accessor call, so reactivity is preserved — the call happens inside the consumer's render — on both the client (`createSlots`) and SSR (`renderToString`), keeping hydration in agreement. A function returning `null`/`undefined` is dropped and an array is flattened one level, matching the `slots`-prop branch; named element-based slots (`slot="x"` children) are unaffected. Enables the `asChild` render-prop pattern without a userland workaround.

### Changed

- **BREAKING: a component that read a raw function out of its own default slot
  no longer receives the function (#476, documented in #534).** The Added note
  above describes the new capability; this is the same change seen from the
  other side. Before 0.14.0 a function child was collected verbatim, so a
  component could pull it out of `slots.default?.()` and call it itself — the
  manual render-prop workaround, which is precisely what people wrote *because*
  core did not invoke function children. The accessor now returns the
  function's **already-invoked result**, so that code silently stops working:
  the `typeof out === 'function'` branch is never taken, and if the fill
  destructures its argument the call throws before the branch is reached.

  The migration is small — declare the scoped props and pass them at the call
  site, which is what the pattern was emulating:

  ```tsx
  // before: core did not invoke the function, so the component did
  type Props = Define.Slot<'default'>;
  const out = slots.default?.();
  if (typeof out === 'function') return out(ctx);

  // after: declare the real scoped type and hand the context to the slot
  type Props = Define.Slot<'default', { active: boolean }>;
  const out = slots.default?.(ctx);
  ```

  In 0.14.0 the types could not help you find those call sites: `SlotsObject`
  intersected an untyped zero-argument `default` accessor with the declared one,
  so `slots.default?.()` compiled even on a slot whose props were declared. As
  of the next release it does not — see the `Changed` note for #536 under
  Unreleased.

- **BREAKING (types): host attributes on a component are now an opt-in
  (#525).** `JSX.IntrinsicAttributes` used to declare `id`, `class`, `style`
  and the `data-*`/`aria-*` patterns. TypeScript adds that interface to
  **every** JSX element type, so those attributes compiled on every component —
  including ones that forwarded nothing, where the attribute silently vanished.
  That is exactly how a component library ends up shipping
  `<Button data-density="compact">` that typechecks and does nothing.

  `IntrinsicAttributes` now carries only `key`. A component that forwards its
  leftover props declares `& Define.Attrs`; one that does not, correctly
  rejects them. **Intrinsic elements are unaffected** — `HTMLAttributes`
  declares `id`, `class`, `className`, `style` and both index signatures
  directly, so `<div class="x">` never went through `IntrinsicAttributes`.

  To migrate: add `& Define.Attrs` to the props type of any component that
  spreads its rest props onto an element. Nothing in this repo needed it,
  which is itself the point — no example passed those attributes to a
  component, because doing so never worked.

  **One honest limit.** TypeScript exempts JSX attribute names that are not
  valid identifiers from excess-property checking, so `data-*` and `aria-*`
  compile on *any* component whatever its props type says. No declaration can
  make those an error; only the runtime forwarding fixes them. Pinned by a
  test so the limit is not mistaken for a gap.

### Fixed

- **SSR gives a component the same props the client does (#527).** The server
  render path had its own props destructure and discarded `$models`, while the
  client merges each model back into props under its own name. A component
  taking `Define.Model<'title', string>` therefore saw `props.title` as a
  `Model` on the client and `undefined` on the server — it rendered from state
  it did not have, and then hydrated against markup that disagreed. Both paths
  now go through the same `splitComponentProps`, so the parity is structural
  rather than two implementations kept in step by hand.

- **`@sigx/resume`: a lowercase event handler no longer makes a boundary
  unrefreshable (#527).** The lossy-snapshot check forgives dropped `on*`
  handlers — they never shape server HTML — but it identified them by
  requiring an upper-case third character, which is the camelCase convention
  rather than a rule. `onclick` is equally valid, it is the spelling the DOM
  attribute types advertise, and forwarding props by spread makes lowercase
  handlers easy to pass along. Those boundaries were stamped
  `refreshable: false` for carrying a handler, which is the one thing the check
  exists to forgive. It now tests `typeof value === 'function'`, which is also
  stricter in the other direction: an `on`-prefixed *data* prop that the
  snapshot cannot carry is correctly still lossy.

- **Framework-internal keys no longer reach the DOM when props are forwarded
  by spread (#523).** Forwarding a component's leftover props onto its root
  element — `const { own, ...rest } = ctx.props;` then `<button {...rest} />` —
  used to carry framework keys with it.

  `key` and `ref` are now peeled before setup runs, alongside `children` /
  `slots` / `$models`, so `ctx.props` never contains them. Both are vnode-level
  concerns the renderer reads off the vnode directly, and leaving them visible
  was a live hazard: a spread onto the root element bound the consumer's `ref` a
  **second** time — with the element, after the renderer had already called it
  with the `expose()` value — and a spread onto a child put a key on it that
  the author never wrote. `lazy` re-forwards `ref` explicitly, so
  `<LazyThing ref={r} />` is unchanged.

  At the element, `patchProp` now also skips `client:*` (a hydration-strategy
  directive is meaningless as a DOM attribute, and SSR already skipped it — so
  a spread rendered `client:load=""` on the client and nothing on the server)
  and any `Model`-valued prop, which would otherwise stringify to
  `[object Object]`. `serializeOpenTagProps` gained the matching skips for
  `modelModifiers` and `Model` values, closing a server/client divergence that
  predates rest props.

  **Behaviour change:** `ctx.props.key` and `ctx.props.ref` are now
  `undefined`. Neither was meaningful to read.

- **`@sigx/runtime-dom` (dev): two spellings of one event on the same element
  now warn (#523).** `onClick` and `onclick` both resolve to a `'click'`
  listener and share one invoker slot, so whichever is patched last silently
  wins and the other never runs — easy to hit once a component sets its own
  handler and a consumer's arrives via a props spread. The collision itself is
  unchanged; it is just no longer silent. `__DEV__` only, once per element and
  event.
- **`{...ctx.props}` forwarding now sees a prop the parent had never passed
  before (#521).** A wrapper that forwards its props by spread —
  `component(ctx => () => <Child {...ctx.props} />)` — did not re-render when
  the parent started passing a *new* prop key, so the child never received it.
  The spread enumerated the props object, and enumeration created no
  dependency on the key set; there was no dep for the new key to trigger. Note
  the asymmetry this had: *removing* a prop always worked, because the spread's
  per-key read had created that dep. Same fix for rest destructuring
  (`const { own, ...rest } = ctx.props`) forwarded onto an element.
- **`@sigx/server`: a nested request scope no longer clobbers the enclosing one
  (#495).** The README documented
  `runWithServerFnContext({ request, locals: { user } }, () => renderHandler(…))`
  as the way to pre-seed a render, and it silently did nothing: the document
  handlers open their own inner scope with the raw request, and an inner scope
  replaced the stored value. A nested scope for the **same request** — same URL
  and method, protocol excluded so a TLS-terminating proxy does not split it —
  now merges: the inner source's fields win where supplied, the enclosing
  `locals` stays the request store. A source naming no request always merges,
  so `runWithServerFnContext({ locals }, …)` is the simplest pre-seed; anything
  genuinely different gets its own store plus a once-per-process dev notice
  naming both. Hand a nested render its own `locals` to isolate it deliberately.

- **`@sigx/resume`: `app.use(resumePlugin())` on the CLIENT no longer disables
  full-tree hydration (#483).** Its install declared
  `boundaries: 'explicit'` unconditionally, which takes `hydrate()` down the
  no-root-walk path — it schedules the boundary table and returns before the
  walk runs. Every resume record is `hydrate: 'never'`, which that scheduler
  skips outright, so an app installing the plugin the way the docstring showed
  hydrated **nothing at all**: a dead shell, no error, no warning. The working
  coexist recipe had to be reverse-engineered by the first app to try it.
  The mode is now opt-in — `resumePlugin({ boundaries: 'explicit' })` — and
  the default leaves core's `'auto'` walk in place, which is what an
  app-rooted install wants. Resume's isolation comes from the server-set
  `hydrate: 'never'`, not from a client hydration default (unlike islands,
  where explicit mode IS the pack's semantics). Behaviour-breaking for anyone
  who relied on the implicit mode; pass the option to restore it. The
  `@sigx/resume` README gains the Client section it never had.

- **`@sigx/vite`: a `form: true` `<form>` that will never be stamped now says
  so (#488).** Two silences, both costing a form its no-JS fallback with no
  diagnostic. A `<form>` in a file outside `sigxResume()`'s `include` was
  never analysed at all — the plugin now warns before the filter bail (gated
  on a cheap `<form` regex, then an import scan). And inside a `*.resume.tsx`,
  a component demoted to hydrate mode by one unextractable capture drops its
  action silently — the generic "not resumable" warning never mentioned the
  form. `serverFn`'s `form` JSDoc now states the resume-component requirement
  up front. §6.4's deferral of hydrate-mode stamping is unchanged; this closes
  the discoverability gap, not the feature gap.

- **A `useData` cell whose value is legitimately `null` no longer flashes a
  skeleton over live content (#485).** The cell derived its state name from
  `data !== null`, so a ready cell holding `null` — a "not found" read — went
  back to `'pending'` on `refresh()`, `loading` flipped true, and `match`
  rendered the **pending arm** over content that was already on screen. That
  is exactly what rev 6 of rfc-async forbids ("`loading` means nothing to show
  yet… it never flashes a skeleton over live content during a background
  revalidate"). Asymmetric, too: an `undefined`-valued cell took the
  `'refreshing'` branch and a `null`-valued one did not. `@sigx/cache` had the
  same bug in the opposite direction — the store already carries a `hasValue`
  bit whose own comment says it exists to disambiguate a legitimate null, and
  the engine threw it away by re-deriving presence with a null test when
  staging a revalidate.

  Reported as "`null` is indistinguishable from *no data* in the
  `__SIGX_ASYNC__` transfer". The transfer is **not** where it was lost: that
  seam is presence-based (`peekRestored` uses `hasOwnProperty`, so a
  transferred `null` — or an `undefined` carried by the codec's `$undef`
  handler — is a hit). No wrapper is needed there, and adding one would break
  the mixed-store/idempotent-transform rule. The conflation was `value !== null`
  standing in for "has a value" inside the cell, and the docs that told users
  to rely on it: the `ready` arm was documented as "the only type-safe route to
  a **non-null** T", when what it actually guarantees — and now says — is that
  the value is **present**.

- **`@sigx/vite`: the dev `resolve.alias` map is real (#487).** It never ran.
  `resolvePackageSrc` looked packages up with
  `createRequire(...).resolve('<pkg>/package.json')`, which fails twice over —
  no `@sigx` package exports `./package.json`, and `createRequire` resolves
  under the **`require` condition**, which none of them declare (they are
  ESM-only). Every lookup threw `ERR_PACKAGE_PATH_NOT_EXPORTED`, so the map was
  always `{}` and the behaviour the README documented had never once executed.
  Nothing asserted on it: the plugin tests covered `optimizeDeps.exclude` and
  `ssr.noExternal` only. Apps compensated with hand-maintained alias maps that
  grew per package and per exports subpath (`examples/spa-ssr` carried 16
  lines; a real consumer app carried the same).

  The map is now generated from what is installed, via `import.meta.resolve`
  (the same conditions Vite and Node apply to an `import`), with an entry per
  `exports` subpath, emitted longest-key-first — Vite matches aliases by
  prefix, so a bare `@sigx/resume` ahead of `@sigx/resume/client` would rewrite
  the subpath into `…/index.js/client`. Targets are the packages' **built**
  entries, never `src`: `__DEV__` is defined only by `defineLibConfig`, so a
  src alias would leave every `if (__DEV__)` in the family referencing an
  undefined global.

  A package the project already aliases is skipped **entirely** — all of its
  entries or none. `mergeConfig(userConfig, pluginResult)` lets the plugin win
  on a key collision, so half-applying over a hand-written map would point a
  bare specifier and its subpaths at different files: the two-live-copies
  failure the map exists to prevent. `examples/spa-ssr`'s hand-written map is
  deleted as a result.

- **`invalidates` now reaches every mounted `useData` read, not only the ones
  carrying a `cache` option (#484).** A mutation's `invalidates` — declaration-level
  on a `serverFn`, or `useAction`'s `cache.invalidates` — silently refetched
  nothing for reads without a `cache` option: `@sigx/cache` delegates those to
  core's default engine, and they never enter `CacheStore.entries`, which is
  the only map `invalidate()` scanned. The key shape was never the issue
  (tuple prefixes matched correctly all along); the `cache` option was the
  discriminator, and `packages/server/README.md`'s own §6.3 example — a
  `useData(getTracker)` with no cache options — did not work.

  Key-addressable refresh moves to `@sigx/runtime-core`, the only place that
  can hold a registry of mounted cells: `invalidateKeys(patterns)` on
  `runtime-core/internals` refreshes matching mounted cells AND drops matching
  keys from the `__SIGX_ASYNC__` transfer blob. `@sigx/cache` delegates to it
  and keeps its own entry sweep. Two consequences beyond the fix: `invalidates`
  works with **no cache pack installed**, and the blob sweep closes a second,
  unreported staleness — every successful fetch is written back to the blob and
  a fresh mount restores from it as `ready` without fetching, so invalidating a
  key the user had navigated away from previously did nothing, and navigating
  back showed the pre-mutation value until a full page load.

  Behaviour widening: calls that silently did nothing now refetch. A pattern
  matching nothing dev-warns instead of failing silently. `preparePattern` /
  `keyMatches` move to runtime-core and are re-exported from `@sigx/cache`
  unchanged; `@sigx/server`'s §6.3 copy stays (that package takes no
  runtime-core dependency by design) and the parity test still pins them.

- **`@sigx/server-renderer` / `@sigx/runtime-core`**: a streamed `$SIGX_REPLACE` region no longer hydrates without DOM references, so the next patch touching it stops crashing with `TypeError: Cannot read properties of null (reading 'parentNode')` (#478). Found building a real app: a `useData` cell that settles during streaming SSR makes the renderer emit a component-level replace; the region hydrated with no visible error, but the component vnode was left with no trailing anchor, and the next reactive patch — a client-side navigation, a cell state change — threw and wedged the app. Three causes, all fixed: the server closes the `data-async-placeholder` wrapper *before* emitting the component's `<!--$c:N-->` marker, so a component hydrating inside the wrapper can never claim it — hydration now **synthesizes a trailing anchor comment** at the end of the component's range instead of borrowing a sibling's node or leaving null, mirroring what mounting always does (nothing is synthesized when the marker is reachable, so ordinary pages are unchanged); the streamed-boundary entry point hydrated the wrapper's children with the wrapper as parent and no marker, and now passes the wrapper itself plus the real marker; and a placeholder the root walk skipped left the parent's vnode a permanent ghost, since an orphan copy was hydrated in its place — the walk now hands the **live vnode** over to the `sigx:async-ready` flow. `patch()`'s replace branch also no longer dereferences a null `dom` (it derives the range from the subtree's first host node, matching the recovery its Text and Element branches already had), so any remaining null-anchored vnode — a hydrated `Fragment` still has no anchor — degrades to a fresh mount instead of a hard crash. One behaviour change: a streamed boundary component's `ctx.el` is now the placeholder's parent rather than the placeholder, matching the non-streamed path.

## [0.13.0] — 2026-07-23

### Changed

- **Breaking (pre-release)** — **single-flight boundary refresh is now data-keyed: the `refreshes` option is REMOVED** (#452; the option never shipped in a release). A mutation no longer names UI components; it declares only `invalidates` — what data changed — and that one declaration now drives BOTH `@sigx/cache` invalidation and §6.3 boundary refresh. During SSR every boundary automatically records the canonical `useData` keys it (or any non-boundary descendant) read — `SSRBoundaryRecord.deps`, folded to the nearest enclosing boundary, correct across streamed/deferred subtrees; the client sends those deps up with an `invalidates`-declaring mutation, and the endpoint re-renders exactly the boundaries whose deps intersect the mutation's patterns (the cache pack's `keyMatches` semantics — a bare fn-ref pattern `[getVotes]` matches `useData(getVotes)` and every `[getVotes, ...args]` read). Component names can no longer drift out of sync, and a boundary that stops reading the data correctly stops refreshing. The explicit `createBoundaryRefresh` component registry and all client apply semantics are unchanged. Migration: replace `refreshes: ['Poll']` with `invalidates: () => [getVotes]` (the fn the boundary reads) and read data via `useData(getVotes)`.

- **Breaking** — **`app.use(pack())` is the ONE pack-install shape** (#413, #418). The second plugin bus is gone: `SSRInstance.use()` is **removed** from `@sigx/server-renderer`, and `createSSR().use(islandsPlugin())` / `createSSR().use(resumePlugin())` no longer exist. A pack's `install(app)` now registers its *server* render hooks too, through the new app-carried seam `provideSSRPlugin` / `getSSRPlugins` / `SSR_PLUGINS_TOKEN`, so installing the pack in the entry-server's per-request app factory is the whole install. Every render path that receives the App merges app-carried plugins after instance plugins, deduped by `name` (first wins, dev-warned), in `app.use()` order — islands-before-resume stays an app decision. Instance-level plugins move to `createSSR({ plugins })`, an advanced/engine channel (the default state plugin, tests, custom engines). Migration:

  ```diff
  - // entry-server.tsx
  - const ssr = createSSR().use(islandsPlugin({ manifest }))
  + // entry-server.tsx — in the per-request app factory
  + const app = createApp(App)
  + app.use(islandsPlugin({ manifest }))
  + app.use(resumePlugin({ manifest: resumeManifest }))
  + const ssr = createSSR()
  ```

  Two related fallouts: `plugin.server.setup(ctx)` now always runs *after* `ctx._appContext` is assigned (setup hooks can resolve app-level provides on every render path — previously only the document path got this right), and the document engine's default `stateSerializationPlugin` yields to an app-carried plugin named `sigx:state`. `mergeSSRPlugins` / `initPluginContext` are exported from `/server` for packs that build their own render contexts.

- **Breaking** (`@sigx/resume`): `createBoundaryRefresh` no longer takes `ssr:`. Pass `plugins: [resumePlugin(...)]` explicitly, or omit it and let the `app` option's app carry the plugin set (`app.use(resumePlugin(...))` in its factory). Dev warns when the resolved set contains no resume plugin.

- **Breaking** (`@sigx/runtime-core`): the per-app type-handler registry is renamed — `provideSSRSerializerHandlers` → **`provideTypeHandlers`**, `SSR_SERIALIZER_TOKEN` → **`TYPE_HANDLER_TOKEN`**, and the `SSRTypeHandler` type → **`TypeHandler`**, now sourced from `@sigx/serialize` and re-exported (#364). The `SSR` prefix was already wrong: a client-side server-function call revives a `Date` with no SSR involved. Custom types now register **once** for both the RPC wire and the state/boundary registry via `app.use(serverPlugin({ types }))` (#411).

- **Breaking for dev-only platform consumers** (`@sigx/vite`): `platform` moves from the second argument of the dev entry factory to the third (#304) — see the `@sigx/vite` entry under **Fixed** below. A factory declaring just `(url)` is unaffected.

### Fixed

- **`@sigx/runtime-core` / `@sigx/server-renderer`**: a duplicated module graph no longer fails in silence (#430). `di/token.ts` has always stated that DI identity must live in one module graph and that a duplicated one "should fail loudly (provides not found)" — but it didn't: a miss is exactly what "nothing was provided" looks like, and every seam reads that as a legitimate default (`getSSRPlugins()` → `[]`, hydrate defaults → core's, type handlers → the built-ins). That ambiguity is what let #425 render resumable and island pages with no boundary table at all and say nothing, from #418 until a user reported it — and no test could have caught it, since a unit test never has two module graphs. New dev-only `hasForeignToken(provides, token)` (`sigx/internals`): the signal is a provides key carrying the token's description that is **not** the token, which reads as a duplicated graph because of the seam contract — descriptions are namespaced `sigx:*` and each is minted in exactly one place — rather than as a guarantee of JavaScript. `mergeSSRPlugins` now calls it under `__DEV__` and warns with the cause, the consequence and the usual fixes. Not wired into `getProvided` — that is the hot injection path, where a miss is ordinarily legitimate. `docs/seams.md` documents the assumption and the check.

- **`@sigx/vite`**: app-carried SSR plugins are no longer invisible to the dev renderer (#425). `createDevRequestHandler` loaded the renderer with `vite.ssrLoadModule('@sigx/server-renderer/node')` — but naming a package as the **root** of an `ssrLoadModule` call always inlines it into the module runner; `ssr.external` only ever governs an *import* made from inside a module. A project that externalizes the @sigx family (the consumer-shaped dev setup `examples/resume`, `examples/ssr-islands` and `examples/storefront` use) therefore ran the renderer inlined while the app's own `@sigx/*` imports resolved through Node: two live copies of the same file, two sets of `Symbol()` DI tokens, and every app-carried provide dropped on the floor. Since #418 made `app.use(pack())` the one install shape, that meant **`resolveBoundary` never ran in dev** — resumable and island pages rendered with no `__SIGX_BOUNDARIES__` table and no `data-sigx-b` ids at all, so every QRL handler fired against a detached scope (`[sigx resume] … carries no data-sigx-b boundary id`) and reads of resumed state came back undefined. Production was never affected (one Node graph). The handler now loads through `virtual:sigx-ssr-node`, a shim whose whole body is `export * from '@sigx/server-renderer/node'`, putting the package behind an import where the project's external/noExternal decision reaches it — one graph in both setups. A dev server running the handler without the `sigx()` plugin falls back to the direct specifier.

- **`@sigx/server-renderer`**: the `__SIGX_ASYNC__` blob's admission check is codec-aware (#420). Admission was a plain `JSON.stringify` test, blind to the boundary codec — a top-level `bigint` was dropped with a dev warning, and a handler-owned value nested in a snapshot (a `bigint` inside a `toJSON` result, a `Map` in a plain object) rejected the whole key, even though the emitter tags all of those and the client revives them. The blob now goes through `admitPayloadEntry` — the same admission boundary props and state signals use — whose fallback round trip runs `stringifyWithHandlers` (registered handlers AND built-ins, at every depth) instead of plain JSON; the nested-value fix reaches boundary props and state signals too. This matters more since #407 gave packs a public writer: a registered custom type in a `registerSerializedState` snapshot previously vanished from the blob while the identical value survived as a boundary prop. Functions, circular structures, and dangerous keys are still rejected with the same warnings; one inherited edge: an explicit `undefined` useAsync value is now admitted (`$undef`) instead of warned-and-refetched.

- **`@sigx/server-renderer`**: state registered during the stream phase no longer silently drops (#407). The state plugin's streamed emission looked up per-component keys that only `useData`/`useStream` recorded, so anything else landing in the results map during a deferred render never reached the client — a store first created below a streamed boundary hydrated from defaults with no warning, and (same early-return) a keyed `useData` inside `<Defer>` under streaming recorded its key under the CHILD's component id while the resolution hook fired with the Defer's, so the key never shipped and the client silently refetched. Emission now drains a request-level dirty-set (`_unflushedAsyncKeys`, the #279 boundary-table discipline; `_asyncKeysByComponent` is removed), so every registration ships with the next flush regardless of which component was resolving, and a new final drain covers registrations no later flush would carry.

- **`@sigx/runtime-core`**: the DI global-fallback warning no longer misfires on windowless clients (#404). `warnSSRGlobalFallback` gated on `typeof window !== 'undefined'` — the "am I a browser?" check `isLiveClient()` (#204) exists to replace, since lynx's BG thread, the terminal runtime and browser Web Workers have no `window` yet *are* live clients. A lynx app therefore printed, at startup with no server anywhere in the process, that every injectable resolving to its legitimate default was "shared across ALL SSR requests". The gate is now `isLiveClient()`; its `typeof window` fallback keeps web behavior identical when nothing declares.

- **`@sigx/vite`**: the dev SSR handler now forwards the request to the entry factory (#304). `createDevRequestHandler` called `createApp(url, platform)` and dropped the request entirely, while both production handlers pass it — `createRequestHandler` as `app(url, req)` and `createFetchHandler` as `app(url, request, platform)`. An app whose factory reads a session cookie therefore rendered **logged-out in dev and correct in production**, and the documented workaround was an AsyncLocalStorage wrapper — the exact thing rfc-ssr-platform §2.3 promises apps never need. Dev now calls `createApp(url, req, platform)`, matching `createFetchHandler` exactly. The sibling `document` callback in the same object already used that shape; only the app factory had diverged.

  **Breaking for dev-only platform consumers**: `platform` moves from the second argument to the third. A factory declaring just `(url)` — every entry in this repo and every documented example — is unaffected. `docs/router-ssr-contract.md` §1 now documents both optional arguments.

- **`@sigx/vite`**: dev SSR no longer paints the whole document unstyled (#359). `createDevRequestHandler` built its template from `transformIndexHtml` alone, which in dev injects only `/@vite/client` — CSS reached through a JS import is served as a module that calls `updateStyle()` at runtime, so the server-rendered head contained **no styles at all** and the browser painted the complete document unstyled until the client entry executed (measured CLS 0.96 on a real app). The handler now walks the SSR module graph and inlines the reachable CSS into `<head>` as `<style data-vite-dev-id="…">` — the shape Vite's client adopts into its sheet map on boot and rewrites in place on HMR, so no rules duplicate and CSS HMR keeps working (a `<link>` would be registered but `updateStyle()` bails early for links, silently killing it). Import order and the cascade are preserved, `?url`/`?raw` imports are skipped, and a failing transform degrades to an unstyled-but-served page rather than a 500. Opt out with `devStyles: false`. Production was never affected. This never surfaced in core's own examples because every one of them inlines a `<style>` block directly in `index.html`. The entry is also loaded exactly **once** per request now, shared by the template and app callbacks.

### Added

- **Stable data keys — `useData(getVotes)` and fn-ref `invalidates` (#452).** Server functions now carry a build-stamped stable key (`__sigxKey = "<stableId>#<name>"`): `@sigx/vite` emits it on the client stub (new 4th positional) **and** appends it to the SSR module, so both sides key identically. On top of it: **`useData(fn)`** — the data identity IS the function; canonical key `'["<stableId>#<name>"]'`, default fetcher calls the fn (stub on the client, in-process wrapper during SSR) — and **`useData(() => [fn, ...args])`** for parameterized reads (`'["<key>",...args]'`, args feed the fn). `serverFn`'s `invalidates` accepts the same references — bare (`() => [getVotes]`) or inside tuples — resolved by the endpoint to plain stable-key patterns before the wire, so `@sigx/cache` consumes `$cache.invalidates` unchanged and the whole read/invalidate loop is declared with same-module, rename-safe references instead of hand-agreed strings. All fn-derived keys are tuples, so a bare-fn pattern prefix-matches its parameterized reads (`@sigx/cache` `keyMatches` semantics). Outside the Vite transform there is no stamp: `useData(fn)` dev-throws with the remedy, and unstamped `invalidates` refs are dropped with a dev warning.

- **`@sigx/server`**: the app-plugin face — **`@sigx/server/plugin`** (#411, #413). `app.use(serverPlugin({ transport, types }))`: `transport` installs the stub transport (endpoint/headers/fetch) via `configureServerFn` with dispose-only-if-current teardown (dev warns when overwriting another app's live transport; a per-request SERVER app's install skips the process-global seam, so one plugin in a shared `createApp` is safe on both sides), and `types` is the one-registration story for custom types — a single `TypeHandler[]` stamps both the RPC wire codec (`__SIGX_SERVERFN_CODEC__`, now tag-keyed so same-tag re-registration replaces) and the state/boundary registry (`provideTypeHandlers`), closing the forked registry #411 named. `registerWireTypeHandlers(handlers)` covers app-less contexts (endpoint-only processes, zero-JS loader pages). The dependency-free `./client` stub entry is untouched; the new entry is budgeted at 1 kB and sits at 428 B.

- **`@sigx/vite`**: **`virtual:sigx-manifests`** — `islandsManifest` / `resumeManifest` inlined in SSR builds, `undefined` under dev — so the per-request app factory can construct its packs (#413). Every `server.mjs` and platform entry loses its manifest plumbing and `ssr:` options.

- **`@sigx/server-renderer`**: a public write path into the `__SIGX_ASYNC__` hydration blob (#407). `SSRContext.registerSerializedState(key, value)` is the supported way for packs that own request-scoped state — `@sigx/store`'s `ssrState` is the canonical case — to enter the blob, replacing duck-typed writes to the private `_asyncResults` map. A `{ toJSON }` value is encoded at EMIT time, so state mutated during the request serializes with its final values; keys share the useAsync/useStream namespace (prefix yours: `store:cart`); re-registering an already-emitted key ships a patch (the client merge is last-write-wins); overwriting a not-yet-flushed value dev-warns. `SSRHelper._ctx` is now typed — the per-request access point packs were already duck-typing (`useResponse`/`useHead` read through it). And a new `onStreamEnd?(ctx)` server plugin hook fires exactly once after the streaming race loop drains, before the completion script — the request's last emission point, which the state plugin uses as its final drain. A step toward the typed pack-extension contract (#416).

- **`@sigx/runtime-core`**: the `__SIGX_ASYNC__` blob accessors (`peekRestored`/`invalidateRestored`/`writeBack`) now gate on `isLiveClient()` instead of `typeof window` (#407, the requested ruling). The reads always went through `globalThis` — only the gate said "browser" — so a windowless client that declares itself live (lynx, terminal, via `declareLiveClient(true)` at import) can now consume an embedder-installed blob instead of silently missing, and `@sigx/store` deletes its planned second reader of the global (the thing `docs/seams.md` calls a bug). Servers are unchanged: undeclared + windowless is still inert, which is what keeps one request's blob out of another's on a long-lived process. One deliberate edge: a browser embedder that calls `declareLiveClient(false)` now gets inert accessors — the declaration wins in both directions, consistent with #204.

- **`@sigx/runtime-core`**: `defineInjectable` takes per-form options — `{ name }` and `{ hint }` (#404). Both make the DI diagnostics usable by a downstream framework. `defineInjectable(factory, { name })` names an injectable whose factory is an inline arrow (`factory.name` is empty for those, so *every* factory-form injectable used to report as the literal `"sigx:injectable"` and the SSR warning could never say which one it meant); unnamed ones now fall back to their definition site, captured dev-only. `defineInjectable(name, { hint })` replaces the generated `suggestion` on the `SIGX202` error, for packs whose injectable is satisfied by rendering something — `'…must be called from a component rendered as a route by <Stack>'` — rather than by `defineProvide`, which the generated text assumes. The hint is read only in dev builds, but the literal lives in the caller's module, so gate it yourself if the bytes matter; prod still carries just `SIGX202` + the name.

- **`@sigx/server`**: **request context for in-process (SSR-time) calls** (rfc-server §7 v1.1, #309 + #352). The most common server-function shape — `sessionFrom(rq.request)` — worked over RPC and **threw** the moment the same function was called during SSR, since an in-process call has no request to expose. Two ways to supply one now: `fn.with({ context: request })` per call, and `runWithServerFnContext(request, fn)` from `@sigx/server/node`, which uses `AsyncLocalStorage` so every server function called anywhere inside the scope sees it — `serverStream` included, which has no `.with()` channel. Explicit wins over ambient; with neither, the descriptive throw stays, because a function reading `rq.request` when nothing supplied one is a bug worth seeing rather than a silent `undefined`. `node:async_hooks` is imported **dynamically**, so loading `@sigx/server/node` does not pull it on a runtime that lacks it — only calling the function does, and `.with({ context })` is the ALS-free form that works everywhere. The ambient request travels through the new `__SIGX_SERVERFN_CONTEXT__` seam (`docs/seams.md`), re-stamped on every scope entry.

- **Hydration adopts the boundary codec, and the duplicated read paths are united** (#374). A `Date` in SSR'd `useAsync` state arrived on the client as a string, a `Map` as `{}`, an explicit `undefined` vanished — the same failure the RPC wire had, on the other half of the boundary. The state blob and boundary records now encode with `@sigx/serialize` and decode on read, closing the rfc-async §7 cache-seed item.

  The uniting mattered more than the wiring. `@sigx/cache` carried a byte-for-byte copy of runtime-core's blob accessors (`peekBlob`/`writeBlob`, plus an inlined `invalidateRestored`), so "add a decode step" had two answers; it now imports `peekRestored`/`writeBack`/`invalidateRestored` from `@sigx/runtime-core/internals` and never touches the global — which also made the pack **smaller** (2.46 → 2.38 kB). `@sigx/ssr-islands` read `window.__SIGX_BOUNDARIES__` directly rather than through `getBoundaryTable()`, so a decode added to "the" accessor would have silently skipped every island; it now goes through the one accessor at no measured cost. And `record.props` vs `record.state` admitted different values — props consulted registered handlers, state had no handlers parameter at all, so the same `Date` survived as a prop and was dropped with a warning as signal state. Both now route through one `admitPayloadEntry` check that asks the codec (registered handlers **and** built-ins) before falling back to the JSON test.

  Two things that check surfaced: a handler-claimed prop used to skip `isSerializable` entirely, taking the `DANGEROUS_KEYS` rejection with it (a `__proto__` key holding a `Date` went through — defence-in-depth held, since `assignmentJs` targets a null-prototype object, but the check was wrong); and the whole suite passed with the write side emitting tags and no reader decoding them, because nothing tested a `Date` in SSR state at all. Thirteen end-to-end cases now pair each emitter with its reader.

  Decoding deliberately does **not** happen in `getBoundaryTable`/`seedBoundaryState`: both sit in the eager scheduler bundle, whose size entry carries no ignore list precisely to guarantee no runtime reaches the eager path. The eager path reads only boundary metadata (`hydrate`, `media`, `flush`, `chunk`), so decode lives in the lazy chunks that actually mount components — and both eager guards came out marginally *smaller*. Registered handlers reach the client through a new `__SIGX_TYPE_HANDLERS__` seam that `provideTypeHandlers` stamps alongside the DI token (browser only — a process-wide list would let two apps' handlers collide across requests), so packs still make one call.

- **`docs/seams.md`** — a registry of every cross-package `globalThis.__SIGX_*` seam: name, direction, writer, reader, contract, and whether it carries data or control (#374). These globals are how packs coordinate without importing each other, and the map existed only by grepping — which is exactly how the islands boundary read above went unnoticed. `AGENTS.md` now requires an entry for any new seam.

- **`@sigx/server`**: **rich wire serialization, both directions** (rfc-server §4, #364). A server function returning `{ createdAt: Date }` used to deliver a *string* — while TypeScript still reported `Date`, because the build transform swaps values but never types, so `.getTime()` threw in production (#351). `Map`/`Set` arrived as `{}`, explicit `undefined` properties vanished, and a `BigInt` threw in `JSON.stringify` and surfaced as a masked 500. All of those now round-trip, on **arguments as well as results**, plus stream chunks and `ServerFnError.data`, by adopting `@sigx/serialize`'s vocabulary. Custom classes register through `globalThis.__SIGX_SERVERFN_CODEC__` — the `$cache` global-seam pattern, no import in either direction — and are consulted *before* the built-ins. **The envelope shape is unchanged**: tags live inside the values, so `{"args": […]}` / `{"data": …}` and the `$cache` sidecar are untouched, and no version field is needed because an unrecognized tag passes through rather than throwing (peers on different versions degrade instead of breaking). Decoding runs *after* the prototype-pollution reviver, so dangerous keys are gone before any tag is interpreted, and a malformed tag payload in a request is a **400**, not a masked 500. Circular structures remain the one unsupported shape. #351's interim `warnNonJsonSafe` dev guardrail is removed. The stub ceiling moves 1.25 kB → 1.75 kB: `@sigx/serialize` is dependency-free precisely so this dependency-free entry can import it, and size-limit still measures it with no ignore list.

- **`@sigx/serialize`** (new package): the **boundary codec** (#364) — `encodeWithHandlers` / `reviveWithHandlers` around a `TypeHandler` interface, plus a built-in vocabulary that works with zero configuration (`$date`, `$map`, `$set`, `$bigint`, `$url`, `$regexp`, `$undef`). The serialize half already existed as a registry seam inside `@sigx/runtime-core`; the **revive half did not exist anywhere**, so every consumer that read state back got raw undecoded JSON — a `Date` arrived as a string, a `Map` as `{}`, an explicit `undefined` vanished, a `BigInt` threw in `stringify`. Both halves now live in one place, **extracted** rather than grown inside runtime-core or duplicated per consumer, because they run on **both sides** of every boundary: encode on the server for the SSR state blob and on the client for RPC arguments, revive the mirror. That symmetry rules out every other home — `@sigx/server` is out because `server-renderer`, `resume` and `cache` must never depend on the RPC layer; `@sigx/server-renderer` is out because the revive half runs in the browser, often with no renderer present; and a codec is not the component model. **Zero dependencies, permanently**: `@sigx/server/client` imports it and is dependency-free by contract, so anything added here lands in a size-limited entry that resume handler chunks replicate. Registered handlers are consulted **before** the built-ins so a pack can own a type they also cover; a user object whose sole key starts with `$` is escaped as `{ $esc: original }` and unwrapped without interpreting the inner key (otherwise `{ $date: 'a string' }` would come back a `Date`); and an unrecognized tag is left in its encoded shape with a `__DEV__` warning rather than throwing, so data written by a newer vocabulary degrades instead of failing and no version field is needed. Handlers see RAW values (the walk visits objects before `toJSON` runs, the only reason `Date` is matchable at all), `toJSON` is honored for values no handler claims, and circular structures throw, matching `JSON.stringify`.

- **`@sigx/runtime-core`**: the per-app type-handler registry is now `provideTypeHandlers` / `TYPE_HANDLER_TOKEN` (#364), renamed from `provideSSRSerializerHandlers` / `SSR_SERIALIZER_TOKEN`, and `SSRTypeHandler` is now `TypeHandler` from `@sigx/serialize`. The `SSR` prefix was already wrong — a client-side server-function call revives a `Date` with no SSR involved. runtime-core keeps only the DI glue, which genuinely needs its `createToken`, and re-exports the codec so consumers that already depend on it need no second import; the measured entry drops from 13.15 kB back to 12.63 kB. Purely additive on the wire: nothing emits a tag yet — the SSR state blob and the RPC wire adopt the codec in follow-ups that wire each read path at the same time, so nothing ships a tag its reader cannot decode.

- **`@sigx/server` / `@sigx/cache`**: server-declared cache directives (rfc-server §6.2, #311). `serverFn({ handler, invalidates: (input, result) => [['cart', input.cartId]] })` declares invalidation **where the data actually changed** — computed after the handler on the *validated* input, attached to the response envelope as `$cache.invalidates`, and fed to `invalidate()` on arrival by `@sigx/cache` (tuple-prefix patterns included) with zero integration code. The packs connect through a global envelope seam (`__SIGX_SERVERFN_CACHE__`, the live-client-marker pattern — no import in either direction; the fn-stub entry stays dependency-free), a throwing seam never breaks the RPC result, and in-process calls skip directives entirely (wire-only). Client-side `cache.invalidates` on `useAction` keeps working; the server-declared form cannot drift from the mutation.

- **`@sigx/server` / `@sigx/vite`**: `serverStream()` — async-generator server functions (rfc-server §6.1, #310). `serverStream(async function* (rq, ...args) { yield … })` streams yields to the client as NDJSON; the generated stub returns a lazy `AsyncIterable`, so a string-yielding stream lands in `useStream` with zero API change (`useStream(key, () => explain(id))` — progressive text, no new client concept). Consumer `break`/`return()` aborts the fetch and the server generator's `finally` runs; mid-stream errors travel in-band under the §5 masking rules (`ServerFnError` verbatim, everything else a masked 500); response headers/status freeze at the first yield, and a throw before it is an ordinary buffered JSON error. Both authoring forms (`*.server.ts` and inline) extract; the live-client guard and browser condition cover streams; `createServerFnHandler` now pumps response bodies with backpressure instead of buffering.
- **`@sigx/netlify`** (new package): the Netlify deployment adapter — rfc-deploy §4.5, Phase 6, closing the RFC's phase plan (#321, #347). `netlify(options?)` rides the public `SigxAdapter` seam: a fully bundled function build, then `generate()` emits the **Frameworks API** channel (Netlify's recommended target for build-tool adapters) — `.netlify/v1/functions/sigx-ssr/` with a generated Functions-v2 wrapper (bare default fetch fn bridging the entry's shared `{ fetch }` shape, plus in-source `config`: `path: '/*'`, `preferStatic: true` so CDN files win, `nodeBundler: 'none'` + `includedFiles` because the output is final) beside the full server output copy and an ESM `package.json`. The publish dir stays the client outDir with its `index.html` removed post-build (`preferStatic` would serve the raw outlet template for `/` — the same shadowing every static tier has; the template is already inlined via `virtual:sigx-app`). `netlify.toml` is **printed, never written** (per the RFC — drift-warned when present). Platform entry scaffolded iff absent (`src/entry.netlify.ts`). Verification is structural: `deploy-smoke:netlify` (new CI job) asserts the layout and runs the SAME shared assertion set as every other tier, invoking the function's default export directly under Node. Reference wiring on `examples/resume` (`vite.config.netlify.ts`, committed `entry.netlify.ts` + `netlify.toml`, separate `dist-netlify/` outDirs).

- **`@sigx/vercel`** (new package): the Vercel deployment adapter — rfc-deploy §4.4, Phase 5 (#321, #345). `vercel({ runtime?: 'node' | 'edge', nodeVersion?, entry? })` rides the public `SigxAdapter` seam: a fully bundled function build, then `generate()` produces the COMPLETE Build Output API v3 layout every build (a generation contract, unlike the scaffold-once wrangler posture) — `static/` copied from the client outDir **minus `index.html`** (the filesystem handle would serve it for `/`, shadowing the document render with the raw outlet template) and minus `.vite/` manifests, `functions/_render.func/` with the bundled server + `.vc-config.json`, and `config.json` routes with the server-fn prefix BEFORE the filesystem handle and the catch-all after. Runtime default is **`node`** per Vercel's current guidance (edge is the opt-in; `generate()` bridges the entry's `{ fetch }` shape to the edge bare-fn contract with a generated wrapper). The `export default { fetch }` entry shape is load-bearing: Vercel's Node launcher detects a web handler by the `fetch` METHOD on the default export. Platform entry scaffolded iff absent (`src/entry.vercel.ts`); deploy with `vercel deploy --prebuilt`. Verification is structural per the RFC — `deploy-smoke:vercel` (new CI job) asserts the generated layout and runs the SAME shared assertion set as every other tier through a fetchFn mirroring the route phases, invoking the function's fetch export directly under Node. Reference wiring on `examples/resume` (`vite.config.vercel.ts`, committed `entry.vercel.ts`, separate `dist-vercel/` outDirs).

- **Deno + Bun deployment** — rfc-deploy §4.3, Phase 4 (#321, #343). No packages, per the RFC: the documented, copyable entries on `examples/resume` ARE the deliverable. **Bun** consumes the EXTERNAL build — the same `dist/` the Node server uses — via `server.bun.ts` (`bun --conditions=production server.bun.ts`): `Bun.serve` with `Bun.file` statics (traversal-guarded, exact file paths only) → server-fn mount → `createFetchHandler`. **Deno** gets the BUNDLED build (Deno cannot select custom export conditions, so the prod dists are baked in at build time): `vite.config.deno.ts` hand-rolls the `SigxAdapter` inline (`{ serverBuild: 'bundled', conditions: ['deno'], runtimeExternal: [/^jsr:/] }` — the plain-object contract demonstrated, no `@sigx/deno`), and `src/entry.deno.ts` runs `Deno.serve` with `serveDir` statics falling through to fn mount + document render. Both run the SAME shared deploy-smoke assertion set as the node and workerd tiers, as new linux CI jobs (`deploy-smoke-deno`, `deploy-smoke-bun`). One composition bug found and fixed in the RFC's §4.3 sketch: the static tier must be GET/HEAD-only — `serveDir` answers other methods with 405 (not 404), which silently swallowed server-fn POSTs.

- **`@sigx/cloudflare`** (new package): the flagship deployment adapter — rfc-deploy §4.2, Phase 3 (#321). `cloudflare(options?)` rides `@sigx/vite`'s public `SigxAdapter` seam: fully bundled workerd-conditioned server build (`conditions: ['workerd','worker']` — the `node` condition deliberately dropped; `runtimeExternal: [/^cloudflare:/]`), a starter `wrangler.jsonc` written iff absent (validated + drift-warned when present, never overwritten; `assets.html_handling: 'none'` is load-bearing — the default handling would serve the raw outlet template for `GET /` before the worker runs), the platform entry `src/entry.cloudflare.ts` scaffolded iff absent then user-owned forever (the PR #322 convention), and `devProxy: true` booting wrangler's `getPlatformProxy()` on the dev server (exposed via `getDevPlatform(server)`, disposed with the server; `@cloudflare/vite-plugin` documented once as the binding-heavy escalation). Build-time-only Node code: no size-limit entry, wrangler an optional peer.
- **`@sigx/vite`**: `SigxAdapter.setup(ctx)` — optional pre-build hook run by `buildApp` before any environment builds, for scaffold-iff-absent inputs (a missing platform entry now fails with the scaffold contract named, not rolldown's raw error). `createDevRequestHandler` gains a pass-through `platform` option (rfc-deploy §4.6) forwarded to the entry factory (second argument) and function-form `document` (third) — existing `createApp(url)` factories are untouched. The sigx plugin exposes `api: { adapter: { name, serverBuild } }` (the mirror of `sigx:server`'s `api.role`), and the server-fn registry chunk is no longer emitted in **bundled** builds — the entry's `virtual:sigx-server-fns` import inlines the registry into the one worker bundle, where a chunk would have no consumer.
- **`@sigx/server`**: the detached-context `AbortSignal` is now created lazily — workerd forbids `new AbortController()` in module global scope, and the module lands in bundled worker graphs. First use always happens inside a handler. (Found by the real-workerd smoke.)
- **Deploy smokes (rfc-deploy §6)**: `scripts/deploy-smoke/` — the honest end-to-end tier asserting on *built app artifacts* with one shared assertion set ("serves identically" made literal). `deploy-smoke:cloudflare` runs the built `examples/resume` (document + static asset + server-fn round-trip) and `examples/storefront` (islands + resume attributes) workers under **real workerd** via Miniflare (programmatic `dispatchFetch`, no ports, no login); `deploy-smoke:node` runs the resume external build under `node --conditions production` with the same assertions, on ubuntu and windows. Both are CI jobs. `verify:pack` packs `@sigx/cloudflare` and builds a second scratch app with `cloudflare()` from real tarballs — the adapter scaffolds the entry and generates `wrangler.jsonc` from the published shape, and the bundled server output is asserted prod-condition-resolved, dev-marker-free, and self-contained (no `node:`/bare imports beyond `cloudflare:`).
- **Examples**: `examples/resume` and `examples/storefront` each gain the committed Cloudflare wiring — `src/entry.cloudflare.ts` (the rfc-deploy §4.1 copyable entry; resume includes the server-fn mount), `vite.config.cloudflare.ts` (separate `dist-cf/` outDirs so the node and worker builds coexist), `wrangler.jsonc`, and a `build:cloudflare` script. `examples/resume/server.mjs`'s prod branch migrates onto `dist/server/sigx-app.js` (the last four-readFile example), and `api.server.ts` reads `globalThis.process?.version ?? 'workerd'` — runtime-agnostic proof the fn ran server-side.

- **`@sigx/vite`**: the deployment build seam — rfc-deploy §3, Phase 2 (#321). `sigx({ ssr })` gains `adapter?: SigxAdapter` (a plain object, not a second plugin — one authority over the ssr environment's module-graph/DI invariant), default `nodeAdapter()` = today's externalized Node output byte-identical. `serverBuild: 'bundled'` produces a fully self-contained server build for edge runtimes: `resolve.noExternal: true`, platform `conditions` as a REPLACEMENT array (so workerd-targeted builds drop the `node` condition) with the `development|production` token resolving to the prod dists, target `esnext`, `runtimeExternal` for platform-scheme imports. Build ordering is now an explicit plugin `buildApp` hook — client → ssr → remaining environments → `adapter.generate(ctx)` over both finished output trees; adapters may hook the dev server via `dev(server)`. The document-side artifacts become code: **`virtual:sigx-app`** exports `template`, `assets` (precomputed `collectAssets`), `manifest`, `islandsManifest`, `resumeManifest` as inlined literals (fs-free output; throws in dev pointing at `createDevRequestHandler`). External builds also materialize it as **`dist/server/sigx-app.js`** — imports of the virtual resolve to the emitted sibling (no duplicate inlining), and a Node `server.mjs` collapses from four `readFile`s to one import (`examples/storefront` refactored as the proof); bundled builds inline the module — one self-contained file is the deliverable. Combining `ssr.adapter` with `sigxServer({ role: 'client' })` is now the config-time error rfc-deploy §3.3 specified, raised through the `api: { role }` seam #331 laid. (#334)
- **`@sigx/server`**: the runtime half of rfc-server rev 2 — native clients (#318, #320). `configureServerFn({ endpoint, headers, fetch })` in `@sigx/server/client`: stubs resolve their transport at **call time**, so a lynx/terminal app (or a bearer-auth web SPA) points every server function at a deployed backend with rotating credentials — one build serves dev/staging/prod; `content-type` merges last and is not overridable, zero config is byte-identical to v1, and the entry stays dependency-free. `origin: 'verify-when-present'` on both request handlers verifies the `Origin` header when present and admits header-less programmatic clients (browser CSRF stays independently blocked by the required JSON content-type; `Origin: null` is a present header and still rejected; the default stays `'same-origin'`). And the live-client guard: the real `serverFn` wrapper now throws when invoked in a declared live client — a native build that skipped the stub swap fails loudly instead of silently running server bodies locally against the detached context.
- **`@sigx/runtime-core`**: `declareLiveClient()` additionally stamps `globalThis.__SIGX_LIVE_CLIENT__` — the marker `@sigx/server`'s live-client guard reads (a global, not an import, so `@sigx/server` stays runtime-free). The `typeof window` fallback deliberately does not stamp; web SSR is unaffected. (#320)
- **`@sigx/vite`**: the build half of rfc-server rev 2 — native clients (#318, #320). `sigxServer()` gains `endpoint` (the fetch target baked into stubs, split from `base` — the server mount path; an absolute URL for remote-server builds), `role: 'auto' | 'client'` (`'client'` declares the whole build a remote-server client: every environment gets stubs and no registry chunk is emitted), and `scan: string[]` (shared `*.server.ts` packages outside the Vite root — absolute registry specs, `/@fs/` dev resolution, watched for HMR). Symbol seeds are now **root-independent stable ids** (nearest-package-qualified, e.g. `@acme/api/src/cart.server.ts`), so every app build of one solution mints identical symbols for a shared server module — this regenerates all hashed symbols once (client and server deploy together, nothing at rest breaks). Every function additionally gets a hash-free **stable symbol** (`<stableId>#<name>`; `role: 'client'` builds bake it into stubs) with **dual registration** in the registry, so backend redeploys never break installed native apps; `serverFn({ id: 'cart/add', handler })` pins routes across file moves (string literal, read statically). New **`@sigx/vite/server-extract`** subpath re-exports the pure extractors (`extractServerFns`, `extractInlineServerFns`, `mintSymbols`, `readServerFnIdOption`, `hash8`, `offsetToLoc`) plus `computeStableId` for non-Vite bundlers (the lynx Rspack loader).
- **`@sigx/server`**: stable-symbol support in the endpoint — `info.name` derives from the after-`#` segment for stable symbols (hashed derivation unregressed), and the options form's type accepts the build-read `id`. (#320)
- **`@sigx/server`**: `matchesServerFn(request, base = '/_sigx/fn')` on `@sigx/server/server` — the routing predicate platform entries compose with (`if (matchesServerFn(request)) return handleServerFnRequest(…)`; rfc-deploy §2). Pathname-under-mount-path match; method deliberately unchecked so a GET reaches the handler's 405 instead of the document handler. And **`@sigx/vite`**: `sigxServer()` exposes `api: { role, base, endpoint }` — the cross-plugin seam the upcoming `ssr.adapter` reads to raise the `role: 'client'` × adapter config error (rfc-deploy §3.3; the error itself lands with `adapter`). (#320, #321)

## [0.12.0] — 2026-07-17

### Added

- **`@sigx/server`** (new package): server functions (RPC) — `serverFn` wraps a function whose body runs only on the server, authored in `*.server.ts` modules (the whole module is server-only; database clients, secrets, `node:` builtins never ship) **or** co-located at module scope of any component file. A wrapped function is a plain async function, so `useData`/`useAction` and the `@sigx/cache` pack compose with zero integration code, and a resumed `@sigx/resume` handler that imports one works as-is — the page still ships ~1 KB of JS and the first click POSTs to the server. No closure serialization, ever: data crosses the boundary only as typed arguments; the options form (`{ input, use, handler }`) adds a Standard Schema validator that always runs server-side and a per-function guard chain no transport can skip. Wire: `POST /_sigx/fn/<content-hashed symbol>` (version skew is a typed, detectable error) with security defaults on — POST-only + JSON media type + same-origin Origin check, unconditional `guard` hook, body cap enforced during read, prototype-pollution keys dropped on both parse sites, prod error masking. Entries: `@sigx/server` (marker; browser condition throws on unextracted use), `/client` (dependency-free fetch stubs, ~450 B), `/server` (`handleServerFnRequest` — WinterCG, directly fetch-handler-shaped for edge runtimes), `/node` (`createServerFnHandler`, the connect-style sibling of `createRequestHandler`; honors `x-forwarded-proto` and `x-forwarded-host`, preserves multi-value `set-cookie`). Design: `docs/rfc-server.md` (#302). (#306, #308)
- **`@sigx/vite`**: new `@sigx/vite/server` entry — `sigxServer()`, the transform half of the server-function pack. `*.server.{ts,tsx}` modules swap wholesale to typed fetch stubs in the client build (non-`serverFn` value exports become throwing server-only stubs; type-only exports pass through); module-scope `const x = serverFn(...)` in any other client-reachable file extracts in place, with imports orphaned by the swap stripped from the client module (server-only deps never load in the browser, dev included) and a mangled export appended for the SSR side — one module instance, no state split. The imports-only capture rule is enforced by a lexically accurate free-variable scanner as hard build errors with source locations (module-scope/component-scope captures, `serverFn` inside a component, JSX in bodies). The SSR build emits a `sigx-server-fns.js` registry chunk (symbol → lazy import, passed explicitly to the prod handler); dev serves the endpoint from `vite.middlewares` with zero wiring. A mid-edit parse failure never serves a server module to the browser (last good stub, else a loud refusal). (#306, #308)
- **`docs/rfc-server.md`**: the server-function RFC — design thesis (two authoring forms, no closure serialization, plain-async-function composition), wire format, security model, and the phased beyond-v1 roadmap (`serverStream`→`useStream` #310, server-declared cache directives #311, zero-JS form actions #312, single-flight boundary refresh #313, bind-extraction research #314). (#303)

## [0.11.0] — 2026-07-16

### Changed

- **`@sigx/reactivity` / `@sigx/server-renderer` / `@sigx/cache`**: production builds now ship compact coded errors for the framework's remaining uncoded throws/logs, extending #230's runtime-core treatment to the other client packages — the full human-readable message stays dev-only (`__DEV__`-stripped from the prod dist), prod ships `SIGX### — see https://sigx.dev/errors/SIGX###/`. New codes: `SIGX500` (`toSignal` write to a read-only property), `SIGX600`/`SIGX601` (SSR client `hydrate()` — container not found / no root component on app), `SIGX602` (`renderDocument` outlet marker missing), `SIGX700` (`@sigx/cache` focus-revalidation trigger threw while subscribing). The two server-renderer `hydrate()` throws and the `renderDocument` throw are now `SigxError` (a subclass of `Error`, so `instanceof Error` is unchanged) carrying `error.code`; the reactivity throw stays a plain `Error` and the cache case stays a `console.error` (both packages can't/needn't reuse `SigxError`). Most other framework warnings were already `__DEV__`-guarded and unaffected. (#289)

- **`@sigx/runtime-core` / `@sigx/runtime-dom`**: runtime-core is now namespace-agnostic — the SVG tag-name Set and the `'svg'`/`'foreignObject'` context formulas moved out of the core renderer into three new optional `RendererOptions` host ops (`getElementNamespace`, `getChildNamespace`, `getContainerNamespace`), implemented by runtime-dom's `nodeOps`. Core threads an opaque boolean namespace flag (cached as `_ns` on vnodes; the `isSVG` parameter of `createElement`/`patchProp` is renamed `ns`, positions unchanged). Hosts that don't provide the ops resolve every element to the default namespace — custom DOM-like renderers must implement them to keep SVG support; DOM behavior via runtime-dom is unchanged. (#284)

### Added

- **`@sigx/reactivity` / `sigx`**: `onScopeDispose(fn)` — register arbitrary (non-effect) teardown with the currently-active scope: the component setup being collected, or the innermost running `effectScope()`. Returns `false` when no scope is active, so callers can fall back to owning disposal themselves. This is the same registration path `effect()`/`watch()` already use internally, exposed for ecosystem libraries tying resources (event listeners, timers, observers) to scope lifetime — the foundation for `@sigx/use` composables. (#296)
- **`@sigx/reactivity` / `sigx`**: `isSignal(value)` — recognizes signal-shaped `{ value }` handles: primitive-wrapper signals (`signal(0)`) and `toSignal`/`toSignals` property views. Orthogonal to the existing predicates (`isReactive` for object signals, `isComputed` for computeds), completing the trio needed for `MaybeSignal<T>`-style accept-anything composable APIs. (#296)

- **`@sigx/runtime-core` internals**: `prodError(code, detail?)` is now exported from `@sigx/runtime-core/internals` (and reaches `sigx/internals` consumers through the existing re-export) so first-party packs build the same `SIGX### — see <url>` prod message without copying the scaffolding. Used by `@sigx/server-renderer`. (#289)

- **`sigx` / `@sigx/runtime-core`**: `app.runWithContext(fn, options?)` — new `RunWithContextOptions` with `asyncAdvice: string | false`, for libraries that run user-authored callbacks in app context (routers invoking navigation guards). The 0.10.0 async-callback warning fired inside such libraries but surfaced to *their* users, naming an API those users never called with a remedy they couldn't apply; a string now replaces the warning's remediation sentence (the sync-only diagnosis stays core-authored), and `false` suppresses the warning without consuming the once-per-app slot. Default message and behavior unchanged; dev-only (stripped from prod builds); the extra argument is safely ignored by 0.10.0 cores. (#276)
- **`@sigx/vite`**: `defineLibConfig` takes an `importSource` option — the module the automatic JSX runtime imports from — defaulting to `'sigx'`, so every existing caller is unaffected. It was hardcoded to the `sigx` umbrella, which carries the DOM renderer, leaving non-web platform packages (terminal, lynx) no way to build their own components against their runtime: the only escape was a per-file `/** @jsxImportSource … */` pragma on every `.tsx` source, since oxc honors a pragma over config. Read only when `jsx: true`. (#277)

## [0.10.0] — 2026-07-15

### Changed

- **`@sigx/vite/islands`**: `sigxIslands()` now auto-keys island signal state — `const state = ctx.signal(…)` declarations in island modules are rewritten so the call carries the declaration identifier as its state-serialization key (the key is a transform↔runtime contract, not component API). Keys are namespaced per island boundary record, so reusing common names like `state` across components is safe; signals not bound to a plain declaration stay local-only. Pairs with `@sigx/ssr-islands`' new named-=-transferred state model (see its changelog). (#235)

- **`@sigx/runtime-core`**: production builds now throw compact coded errors — `SIGX### <detail> — see https://sigx.dev/errors/SIGX###/` — while dev builds keep the full message and `suggestion` (dev text unchanged). `error.code` is identical in both modes; only the prod `message`/`suggestion` shape changed. The previously uncoded runtime throws now use `SigxError` with new codes: `SIGX203` (defineFactory setup return type), `SIGX300` (`useData`/`useAction`/`useStream` outside setup), `SIGX400`/`SIGX401` (destroyed topic / topic group) — these were plain `Error`s before. Saves ~0.9 KB brotli across the framework. (#230)

### Added

- **`@sigx/vite`**: `defineLibConfig` now defines the `__DEV__` compile-time flag in both build passes — `false` in the prod-dist pass (dev-only blocks are minifier-stripped, as NODE_ENV guards were), and the runtime `process.env.NODE_ENV !== 'production'` expression in the dev pass (emitted dist is unchanged). Package sources use `__DEV__` for dev-only guards; emitted dists are byte-identical to the NODE_ENV-guard form. (#232)

- **`@sigx/runtime-core`**: dev-only guard on `app.runWithContext` — when the callback returns a Promise (or any thenable), dev builds warn once per app that the context applies only to the synchronous portion (after an `await`, DI lookups silently fall back to realm instances; re-enter with another `runWithContext` call). Return value passes through unchanged; stripped from prod builds. AsyncLocalStorage-backed async continuations were assessed and deferred (browsers have no ALS — revisit when TC39 AsyncContext is cross-platform). (#219)
- **`sigx` / `@sigx/runtime-core`**: required injectables — `defineInjectable<T>('Name')` (name instead of factory) declares a service with **no** global-singleton fallback: used without a provider it throws the new structured `SIGX202` error naming the injectable, and `defineProvide(useX)` without an explicit factory fails the same way. Replaces the hand-written throwing-default-factory idiom for per-app/per-request services (routers, stores). (#213)
- **`@sigx/runtime-core`**: dev-only SSR leak warning — when a factory-form injectable falls back to its module-global singleton **on the server while an app exists** (during a component render or inside `app.runWithContext`), dev builds warn once per token that the instance is shared across all SSR requests in the process. Client-side zero-config usage stays silent; stripped from prod builds. (#213)

- **`@sigx/vite`**: SSR mode (Phase 3 of `docs/rfc-ssr-platform.md` §3, #203): `sigx({ ssr: { entry } })` orchestrates the client + server builds via the environments/builder API — ONE `vite build --app` emits the client bundle with its asset manifest (`dist/client`) and the server entry (`dist/server`, dependencies externalized so the bundle shares one module graph with the production request handler). New `@sigx/vite/ssr` entry: `createDevRequestHandler(vite, { entry })` — the dev server becomes `createServer` plus one handler (per-request `transformIndexHtml` + `ssrLoadModule`, SSR stacks mapped to source, the renderer loaded through the module runner so DI identities stay whole) — and `collectAssets(manifest, entries, base?)`, resolving Vite client-manifest entries (files + transitive static imports + CSS) into the `DocumentOptions.assets` shape. (#206)
- **`@sigx/vite/islands`**: `sigxIslands()` — the plugin the islands manifest option has anticipated since #119. Island modules (`*.island.tsx?` or anything under `islands/`) get `__islandId` stamped on named component exports; importing `virtual:sigx-islands` from the client entry registers a code-split lazy loader per island; the client build emits `.vite/sigx-islands-manifest.json` (`{ chunkUrl, exportName }` per island) for `islandsPlugin({ manifest })` on the server. (#206)
- **`@sigx/server-renderer/node`**: `createRequestHandler({ template, app, document?, isBot?, ssr? })` — the copyable production handler (§3.3, open question 6 as proposed): crawlers get blocking documents, everyone else shell-first streaming; the shell's `{ status, headers, redirect }` writes the response head before the first byte; redirects send no body; shell failures route to `next()`/500. Explicitly not a meta-framework. (#206)
- **`@sigx/server-renderer`**: `DocumentOptions.assets` (`{ modulepreload, stylesheets }`) — manifest-fed links injected before `</head>` in the first flush, plus an automatic `<link rel="modulepreload">` for every boundary chunk recorded during the walk (deduped; URLs escaped; nothing emitted when nothing applies). Closes the deferred `ssr-next` F9 item. (#206)
- **`docs/router-ssr-contract.md`** (§3.2): the router SSR contract — per-request provide + the `createApp(url)` entry contract, route → lazy chunk refs feeding `assets` and the pre-hydration settling rule, miss/guard intent through `useResponse`. Spec'd in core, built in the router repo; `examples/spa-ssr` implements every clause (the hand-wired server collapses to the two handlers, the hardcoded route-chunk preload is gone, one build command replaces the double build). (#206)
- **`@sigx/runtime-core` internals**: `declareLiveClient()` / `isLiveClient()` — an explicit live-client declaration for non-web renderers. `useData`/`useStream` auto-run was gated on `typeof window !== 'undefined'`, which tests "is this a browser", not "is this a live client": on windowless client runtimes (signalxjs/lynx, signalxjs/terminal) reads mounted into `pending` and silently never fetched. Non-web platform-identity modules now call `declareLiveClient()` once on import; without a declaration the browser check remains the fallback, so web and SSR behavior are unchanged. (`@sigx/runtime-dom/platform` deliberately does NOT declare — the `sigx` umbrella evaluates it server-side too.) (#204)
- **`@sigx/cache`**: renderer-portable — depends on `@sigx/runtime-core` + `@sigx/reactivity` instead of the `sigx` umbrella (no DOM renderer in its module graph; module augmentation moved to `@sigx/runtime-core`, reaching `sigx` consumers unchanged), fetch-on-mount rides the live-client signal, and the focus-revalidation event source is pluggable: `cachePlugin({ revalidateTrigger })`, DOM focus/visibility as the web default. (#205)

### Fixed

- **`@sigx/vite`**: the HMR transform no longer injects into SSR transforms — `ssrLoadModule`'d component modules previously received the browser HMR wrapper (and its registry side effects) on the server render path, since the transform keyed only on `command === 'serve'`. (#206)

- **`@sigx/server-renderer`**: `useResponse()` — the per-request response seam (Phase 2 of `docs/rfc-ssr-platform.md` §2.1, #201): components signal `status(code)` / `redirect(location, status?)` / `header(name, value)` during the server render; values collect on the per-request context and surface on the document shell promise as `{ status, headers, redirect }` (the new resolution value of `shell`), so the HTTP layer writes the response head before piping. A redirect short-circuits the body — the chunk stream produces no bytes. Inert outside SSR. (#202)
- **`@sigx/server-renderer`**: `errorScope` works on the server (#201 §2.2): a throw below a scope bubbles to the owning component, which rewinds everything its subtree produced (scoped subtrees suppress mid-subtree flushing so the rewind is always possible) and renders the scope's `fallback(e, retry)` in place — the client's visual contract. The caught boundary is marked in `__SIGX_BOUNDARIES__`; on hydration the scope is seeded errored so the fallback hydrates against the server's fallback HTML and `retry()` performs a real remount. The hydrator now applies the errorScope render wrapper (previously scopes never re-rendered their fallback in hydrated apps). (#202)
- **`@sigx/server-renderer/node`** (new entry, §2.3): `renderToNodeStream`, `renderDocumentToNodeStream`, and a `toNodeStream(chunks | webStream)` adapter for plugin-driven instances. `SSRInstance` gains the runtime-agnostic primitives `renderChunks` and `renderDocumentChunks` (chunks + shell promise). A new CI job (`pnpm test:edge`) streams a document through the production dist with every Node builtin import forbidden — WinterCG cleanliness as a tested guarantee — and the README documents the isolation contract (per-request `SSRContext`; AsyncLocalStorage never required). (#202)
- **`sigx` / `@sigx/runtime-dom`**: `useHead` graduates into the document contract (§2.4): new `base` (last wins), `noscript` and `style` (raw content only through the explicit `innerHTML` opt-in), and `priority` ordering (ascending, ties in call order); `htmlAttrs`/`bodyAttrs` — previously client-only — now patch the document template's `<html>`/`<body>` tags during `renderDocument`. (#202)

### Changed

- **`sigx/internals` / `@sigx/runtime-core`** (internals): typed DI seam tokens — new `createToken<T>(description)` returning a branded `InjectionToken<T>` (a plain symbol at runtime), plus `getProvided`/`setProvided` and a typed `lookupProvided` overload. `ASYNC_ENGINE_TOKEN`, `SSR_SERIALIZER_TOKEN`, `HYDRATE_DEFAULTS_TOKEN`, and `ERROR_SCOPE_TOKEN` migrate, deleting every `as X | undefined` cast at seam reads. Tokens stay plain `Symbol` (never `Symbol.for`) so a duplicated module graph still fails loudly instead of blurring versions. Type-level only; token declarations lose `unique symbol` typing. (#217)
- **`@sigx/runtime-core`**: `app._context` (and `_rootComponent`) are no longer `@internal` — they are documented as the stable plugin-author surface: inside `install(app)`, pass `app._context` to seam provide-helpers or use its `provides`/`disposables` directly. `@sigx/ssr-islands` and `@sigx/server-renderer`'s client plugin drop their `(app as any)` casts accordingly; the runtime-core README gains a "Writing plugins" section. No runtime change. (#218)
- **`@sigx/runtime-core`** (behavior, pre-1.0): an explicitly provided `undefined` now shadows an injectable's fallback instead of falling through to it — `defineProvide(useX, () => undefined)` resolves to `undefined` (internal lookups distinguish "not provided" from "provided `undefined`"). (#213)
- **`@sigx/runtime-core`** (behavior, pre-1.0): app-level provides are read **live** through the root `AppContext` instead of being copied onto the root component at mount — `app.defineProvide` calls made after `app.mount()` are now visible to components mounted afterwards. Precedence is unchanged: component-tree provides still win. (#213)
- **`@sigx/server-renderer`** (breaking, pre-1.0): ONE error seam (§2.2) — `SSRContextOptions.onError(error, info)` with `info: { phase: 'shell' | 'stream', componentId?, componentName?, boundaryId? }` receives per-component render failures on both the synchronous and the streamed path, plus request-level shell/stream failures (phase-only info); `renderError(error, info)` is the configurable failure HTML (default: the stable `<!--ssr-error:ID-->` comment, plus a visible diagnostic box in development). The hard-coded `<div style="color:red;">` streamed-failure markup is deleted. `DocumentOptions.onError`'s second parameter is now the info object instead of a bare phase string. (#202)
- **`@sigx/server-renderer`** (hardening): head attribute escaping now covers `<`/`>` (was `&`/`"` only), and raw `innerHTML` content for script/style/noscript neutralizes closing-tag sequences (`</tag` → `<\/tag`) so a payload cannot terminate its element — script innerHTML was previously emitted fully raw. (#202)

### Removed

- **Breaking** (`@sigx/server-renderer`): `SSRContextOptions.onComponentError` (folded into `onError` + `renderError`), and `SSRInstance.renderNodeStream` / `SSRInstance.renderDocumentToNodeStream` plus the `./server` exports of `renderToNodeStream` / `renderDocumentToNodeStream` — the Node Readable shapes live in `@sigx/server-renderer/node` (wrap `renderChunks` / `renderDocumentChunks` with `toNodeStream` for plugin instances). (#202)

- **`@sigx/server-renderer`**: the SSR boundary model (Phase 1 of `docs/rfc-ssr-platform.md` §1, #199): `SSRBoundary` with two orthogonal axes — `flush: inline|stream|skip` × `hydrate: load|idle|visible|media|interaction|never` — decided by the new pre-setup `resolveBoundary` plugin hook (first plugin wins, consulted after id allocation but before the setup context is built and `__setup` runs). `flush: 'skip'` is true skip-SSR: setup never runs and core emits a `<div data-boundary="ID" style="display:contents;">` wrapper (the client's mount container) around an optional `fallback` vnode; `flush: 'stream'` degrades to inline when there is nothing to defer, and a stream boundary's `fallback` renders inside the placeholder in place of the initial-state pass. Accepted boundaries are recorded in a per-request table (`SSRContext._boundaries`, `recordBoundary`/`getBoundary`) and emitted as `window.__SIGX_BOUNDARIES__` — an executable null-prototype assignment sharing the `__SIGX_ASYNC__` serializer discipline; empty tables emit nothing, so boundary-free pages are byte-identical. Mid-stream, core re-emits a resolved boundary's record as the `$SIGX_REPLACE` preScript so post-async state mutations land before `sigx:async-ready`. (#200)
- **`@sigx/server-renderer/client`**: selective hydration is THE hydrator (rfc-ssr-platform §1.2): the boundary hydrator reads `__SIGX_BOUNDARIES__` and schedules each boundary per strategy — including the new **`interaction`** strategy (first pointerdown/keydown/touchstart/focusin; once, passive, no event replay) and `never`. Per-app hydration defaults ride a new DI seam (`HYDRATE_DEFAULTS_TOKEN` / `provideHydrateDefaults`): `boundaries: 'explicit'` hydrates only table entries with no root walk (islands mode), the `'auto'` default walks and intercepts recorded boundaries — a page with only `hydrate: 'load'` boundaries degenerates to today's single walk and a page with no table pays nothing. The component registry, chunk loader, boundary-state staging (#120 hand-off), and the streamed-boundary (`sigx:async-ready`) flow move here from `@sigx/ssr-islands`; `beforeHydrate → false` stays as the resumability escape hatch. (#200)
- **`sigx/internals` / `@sigx/runtime-core`**: `SSR_SERIALIZER_TOKEN` / `provideSSRSerializerHandlers` — a per-app type-handler registry for SSR state serialization (`SSRTypeHandler`: `test`/`serialize`, handlers see raw values before `toJSON`), mirroring the `provideAsyncEngine` seam from #195. Handlers reach `__SIGX_ASYNC__` and the boundary table through one shared serializer module. (#200)
- **`@sigx/ssr-islands`**: the `client:interaction` directive, and a pluggable app mode — `app.use(islandsPlugin())` declares islands hydration (`install()` provides `{ boundaries: 'explicit' }` through the core seam and registers the client hooks), so `app.hydrate('#app')` schedules only islands; package installation alone never changes page semantics. (#200)

### Changed

- **`@sigx/ssr-islands`** (breaking, pre-1.0): rebuilt as the reference pack on the boundary model — `resolveBoundary` maps `client:*` directives onto boundary records (`client:only` decomposes into `flush: 'skip'` + `hydrate: 'load'`), captured signal state (#120) writes into the core record, and the client scheduler/registry/chunk-loader modules become facades over the core hydrator. **`__SIGX_ISLANDS__` is gone** — replaced by the core `__SIGX_BOUNDARIES__` table — and the skip-SSR placeholder attribute is now `data-boundary` (was `data-island`). The pack keeps zero privileged access. (#200)

### Removed

- **Breaking** (`@sigx/server-renderer`): the `suppressComponentRender` and `handleAsyncSetup` plugin hooks — both fold into `resolveBoundary` (the one sanctioned frozen-contract revision, rfc-ssr-platform §1.3; no deprecated aliases). Consequences: the old async `'skip'` mode (run setup, render nothing) is no longer expressible, the `handleAsyncSetup` placeholder-string override is gone (the `data-async-placeholder` wrapper is a frozen core literal), and core always owns the deferred render — plugin-owned streams remain via `getStreamingChunks`. (#200)

- **`@sigx/cache`** (new package): cache POLICY for value-first async, riding the rfc-async §7 pack contract (#195). `app.use(cachePlugin())` installs a per-app engine; call sites opt in via the `cache` option the pack's module augmentation adds to core's open `AsyncOptions`/`ActionOptions`: `staleTime` (fresh values serve without fetching; stale ones serve immediately and revalidate as `'refreshing'`), `gcTime` retention across unmounts, `revalidateOnFocus`/`revalidateOnInterval`, `keepPreviousData` across key changes, `invalidate()`/`mutate()` write-through on cached reads, and per-action `invalidates` (exact keys or tuple prefixes) + `optimistic` apply with conditional rollback. Adopts `__SIGX_ASYNC__` as its initial cache state (blob-as-seed); reads/actions without `cache` options delegate to core's default engine verbatim.
- **`@sigx/runtime-core`**: the §7 provider seam is now installable per app — `useData`/`useAction` resolve an app-provided `AsyncEngine` (DI token, `provideAsyncEngine` + the delegable `defaultAsyncEngine` exported via internals) when no SSR per-instance provider is present. Core's key machinery (getters, canonical tuple identity, dev guards) stays in front of any engine; the SSR `_useAsync` seam is unchanged and still takes precedence. (#195)

### Fixed

- **`@sigx/runtime-core`**: an element vnode passed **as a component prop** (a fallback, an icon, an array of items) now reaches the renderer as its raw object. Previously the reactive props proxy wrapped it — and, transitively, its dom node — corrupting the renderer's bookkeeping when the vnode toggled out of the tree: text children were removed while their element stayed behind, later mounts landed at the container end, and re-showing or unmounting threw inside the DOM (`removeChild ... is not a child of this node`). The props accessor now unwraps vnode-shaped values (the prop read itself stays reactive, so replacing the prop re-renders as usual), and `<Defer>`'s interim `toRaw` workaround is removed. (#191)

## [0.9.0] — 2026-07-13

Value-first async lands (Phase 1 of `docs/rfc-async.md` rev 8, #189): one reactive async-cell concept exposed as a read/write pair — `useData` (keyed reads) and `useAction` (manual writes) — rendered with co-located `match`, coordinated with `all()`, with one thin tree wrapper `<Defer>` and setup-time `errorScope` replacing the React-style `<Suspense>`/`<ErrorBoundary>` wrappers. Pre-1.0, no-compat: the old primitives are removed outright.

### Added

- **`sigx` / `@sigx/runtime-core`**: `useData(key, fetcher, opts?)` — THE keyed async read. Key is mandatory (data always has identity): a static string, or a reactive getter returning a string or a tuple of JSON primitives (canonical-JSON identity; a falsy getter result skips the fetch — state `'idle'`). The key is the fetcher's first argument (one shape everywhere: `(arg, ctx) => Promise<T>`); fetchers run untracked (dev warns on a signal read inside one). `AsyncState` gains a `state` enum (`idle | pending | ready | refreshing | errored`) and `match(arms)` — the typed path to a non-null value, with an `idle` arm and `(error, retry, stale)` in the error arm. Pinned semantics: key change hard-resets (value cleared, `'pending'`); same-key `refresh()` keeps the value (`'refreshing'`); `loading === (state === 'pending')` only; `refresh()` never rejects; a superseded run never writes state or `.error`; the underlying fetch aborts only when unshared (the in-flight dedupe map stays). `{ server: false }` keeps a read client-only (SSR renders the pending arm). (#189)
- **`sigx` / `@sigx/runtime-core`**: `useAction(fn, opts?)` — the manual write counterpart. Never auto-runs; `run(input)` never rejects (resolves `RunResult<T>`; `SupersededError` is exported and distinguishable); in-flight requests are never aborted; `retry` re-runs the last input; `reset()` returns to `'idle'`. `ActionOptions` is an open, deliberately empty interface — packs augment it. (#189)
- **`sigx` / `@sigx/runtime-core`**: `all()` — combine reads for all-or-nothing gating: object form (named `value`/`errors` records) and rest-tuple form; first-error-wins `.error` with collect-all `.errors`; combined `refresh()` refreshes every member in parallel; any idle member holds the combination at `'idle'`, any refreshing member (all values present) keeps the ready arm rendering. (#189)
- **`sigx` / `@sigx/runtime-core`**: `<Defer fallback={…}>` — the one tree-positional async wrapper. Client: covers lazy chunk loading only (pending data renders through the owning component's `match`). SSR streaming: the fallback flushes with the shell and ONE replacement arrives when everything pending beneath it — lazy chunks and keyed `useData` reads — resolves. (#189)
- **`sigx` / `@sigx/runtime-core`**: `errorScope({ fallback, onError })` — setup-time call scoping the calling component's subtree via DI. Catches descendant setup/render/re-render throws (`handleComponentError` walks the instance parent chain, nearest scope first, before plugin hooks and the app handler — and even without an app context); `retry` genuinely remounts the subtree (descendant effects stopped, `onUnmounted` run) rather than flipping a flag. Does not catch fetcher rejections (they land on `.error`) or event-handler throws. (#189)
- **`sigx` / `@sigx/runtime-core`**: chainable `app.onError(handler)` — the app-level error handler (renames `app.config.errorHandler` to `config.onError`). Unhandled data errors from a `match()` without an `error` arm bubble here (info `'async'`) after the errorScope walk. (#189)
- **`@sigx/runtime-dom`**: DOM event-handler and model write-back throws now route through `handleComponentError` (info `'event handler'`, instance `null`) — a returning-`true` app `onError` swallows them; otherwise they rethrow as before. `patchProp` gained an optional trailing `appContext` parameter (renderer-internal). (#189)

### Changed

- **`@sigx/server-renderer`**: `serverUseAsync` returns the new `AsyncState` shape (state enum + `match`); server cells are only ever `pending`/`ready`/`errored`. Data errors on the server are always SOFT — the component renders its error arm; a rejecting keyed read no longer routes to the component error fallback / red streaming replacement (setup throws still do). `{ server: false }` renders the pending arm. Wire format, request-level dedupe, and the `_useAsync`/`_useStream` provider seams are unchanged; tuple keys serialize under their canonical JSON string. (#189)
- **`@sigx/runtime-core`**: `lazy()` rebuilt without the thrown-promise protocol: the wrapper reads a factory-level load signal, renders `null` while the chunk loads, registers with the nearest `<Defer>` at setup time via DI, and a rejected chunk throws from render into the standard error path (nearest `errorScope`, then app `onError`). `preload()`/`isLoaded()`/`isLazyComponent` are unchanged. (#189)
- **`@sigx/runtime-core`**: async options flow through the provider seam whole (open `AsyncOptions`/`ActionOptions` interfaces — packs augment them, per the RFC §7 pack contract); the default engine dev-warns on option keys no installed pack handles. (#189)

### Removed

- **Breaking**: `useAsync` (replaced by `useData` — every call site gains the leading key argument in the fetcher: `(ctx) => …` becomes `(key, ctx) => …`), the unkeyed bare-fetcher form (use `{ server: false }` with a key), the `throwOnError` option (errors are always values; render them via the `error` arm), `<Suspense>` (+ `SuspenseProps`), `<ErrorBoundary>`, the throw-a-promise protocol and `registerPendingPromise`, the suspense-boundary async-context APIs, and `app.config.errorHandler` (now `config.onError` / `app.onError()`). (#189)

## [0.8.0] — 2026-07-13

Performance-and-correctness release from a full review of the reactivity and renderer hot paths: the keyed diff is now LIS-based (Vue-3-style), effect re-runs reuse their dependency links instead of tearing down and re-subscribing, and a batch of real bugs found during the review — SVG namespace inconsistencies, dropped falsy keys, keyed fragment/component reorders losing their content, and a throwing effect wedging its siblings — are fixed.

### Changed

- **`@sigx/reactivity`**: effect and computed re-runs reuse their dependency links (Vue 3.4-style active-link reuse) instead of full teardown plus re-subscription — a stable re-run performs zero allocations and zero Set operations per tracked read, and duplicate reads within a run dedup for free. Re-tracking an effect with 50 stable dependencies is ~1.36x faster; the two-pass mark/flush, queued-effect dedup, and value-change cutoff semantics are unchanged. (#162)
- **`@sigx/runtime-core`**: keyed reconciliation is Vue-3-style — prefix/suffix sync plus a longest-increasing-subsequence pass that moves only the nodes outside the stable subsequence (a 100-row benchmark shuffle drops from ~99 DOM moves to 76; swaps move exactly the two displaced rows). Elements with a single unchanged-type child skip the reconcile machinery entirely (2–4x faster partial updates in benchmarks). (#163, #184)
- **`@sigx/reactivity`**: hot-path allocation work throughout — the exotic-builtin check (`shouldNotProxy`) exits plain objects and arrays on two pointer compares with a per-prototype verdict cache (reads of Date/typed-array values ~1.5–2.3x faster), array mutators and multi-dep writes batch without per-call closures, `$set` is one stable closure per proxy (`state.$set === state.$set`), collection methods are no longer re-bound per access (`m.set === m.set`), and the nested-object cache allocates lazily. (#173, #177, #181)
- **`@sigx/runtime-core`**: `jsx()` clones component props once instead of twice per vnode and the model path avoids an `Object.keys` allocation — component mounting is measurably cheaper. (#152)

### Fixed

- **`@sigx/runtime-core`**: reordering keyed **fragment or component** children now moves their entire rendered content. Previously the reconciler moved only the child's trailing anchor comment (`vnode.dom`), leaving the fragment's nodes / the component's subtree behind in the old position. Keyed reconciliation also now minimizes DOM moves with a longest-increasing-subsequence pass (Vue-3-style): a reorder moves only the nodes outside the stable subsequence instead of nearly every displaced node. (#184)
- **`@sigx/runtime-core`**: falsy JSX keys are no longer dropped — `key={0}` and `key=""` now actually key their elements instead of silently falling back to positional diffing. Keys are also normalized to strings once at vnode creation, so keyed reconciliation compares them without per-diff coercion (`key={1}` still matches `key="1"`). (#169)
- **`@sigx/reactivity`**: an effect that throws mid-notification-wave no longer permanently wedges the other effects queued in the same wave. Previously the abandoned effects kept their internal queued flag while being dropped from the queue, so no later write could ever re-run them. (#179)
- **`@sigx/runtime-core`**: SVG namespace handling is now consistent between mount and patch. Previously patch re-derived SVG-ness from the tag name alone, so HTML elements whose names also exist in SVG (`title`, `text`, `image`, …) were patched down the SVG attribute path, elements inside `<foreignObject>` were misclassified, components mounted inside an `<svg>` rendered their subtree in the HTML namespace, and a child newly mounted during a fragment patch inside an `<svg>` (or a component swapping its root element type) lost the namespace entirely. The namespace is now computed once at mount, cached on the vnode, and threaded through fragment patches, type replacements, and component mounts. (#166)
- **All packages**: published tarballs now include `src/`, so the shipped declaration maps (`dist/*.d.ts.map`) resolve and go-to-definition from `node_modules` lands in real TypeScript source instead of a missing file. (#158)
- **`@sigx/vite`**: the `sigx-types` CLI advertised in the README is now actually installable — the package manifest was missing its `bin` entry, so `npx sigx-types` could not resolve it. Also reordered the package's `exports` conditions to list `types` first, matching every other package. (#150)

## [0.7.0] — 2026-06-15

Slot-presence semantics fix: a slot is now a callable accessor only when the parent actually provided content for it — `default` included — and reads as `undefined` otherwise. This makes presence a plain truthiness / optional-call check and resurrects the documented `slots.x?.() ?? fallback` pattern, which previously could never render its fallback.

### Added

- **`@sigx/server-renderer`**: new `suppressComponentRender(id, vnode, ctx)` server plugin hook. It runs after a component's context is built (so `transformComponentContext` has run and the id is assigned) but before `setup()`/render, and lets a plugin skip running the component entirely and emit a placeholder string in its place — the seam needed for true skip-SSR. Returning `{ placeholder }` suppresses the component's `setup`/render and its `afterRenderComponent` call; core still emits the trailing `<!--$c:id-->` marker so hydration anchors correctly. Works in both string and streaming modes. (#122)
- **`@sigx/ssr-islands`**: `client:only` islands now genuinely skip SSR. Instead of rendering and hydrating in place like `client:load`, the component is no longer run on the server — an empty `<div data-island>` placeholder is emitted (the island still appears in `__SIGX_ISLANDS__`, with no captured state) and the client mounts the component fresh into it. Built on the new `suppressComponentRender` hook. The dev warning that `client:only` behaved like `client:load` is removed. (#122)
- **`@sigx/server-renderer`**: client-side `transformComponentContext` hook on `SSRPlugin.client`, the hydration-time mirror of `SSRPlugin.server.transformComponentContext`. It is invoked after a component's `ComponentSetupContext` is built but before `setup()` runs during hydration, receiving `(vnode, componentCtx)` and able to mutate or replace the context (e.g. swap `ctx.signal`). This restores server/client symmetry — hydration is now as pluggable as render — while keeping core strategy-agnostic (no `client:*`/islands knowledge). (#120)
- **`@sigx/ssr-islands`**: island components now restore their server-captured signal state on hydration. The pack implements the new client `transformComponentContext` seam to swap `ctx.signal` for a restoring variant that seeds each signal from the captured `__SIGX_ISLANDS__[id].state` (falling back to the literal initial), so an island resumes from its server value instead of re-initialising. The previously inert `initIslandHydration` wiring hook is removed. (#120)

### Changed

- **`@sigx/runtime-core` (breaking)**: slot accessors now reflect presence. Previously the slots object returned a callable for *every* key and empty slots returned `[]`, so `slots.header` was never `undefined`, optional chaining never short-circuited, and `slots.header?.() ?? fallback` was dead code — the fallback could not render. Now a slot — `default` and named slots alike — is a function only when content was provided for it and is `undefined` when it was not, so presence is a normal `slots.x` truthiness / `slots.x?.()` / `slots.x?.() ?? fallback` check. Presence stays reactive: a slot appearing or disappearing across a re-render flips the accessor between a function and `undefined` and re-renders the consumer; a slot supplied via the `slots` prop counts as present regardless of what it returns. Type-level, `default` and declared slots are now optional on the slots object, surfacing the few call sites that assumed presence as type errors. **Migration:** call slots optionally — `slots.default?.()` instead of `slots.default()` — since an unprovided slot (including `default` on a childless component) is now `undefined` and calling it directly throws. (#42)

### Removed

- **`@sigx/runtime-core`**: the deprecated flat type aliases `DefineProp`, `DefineModel`, `DefineEvent`, `DefineSlot`, and `DefineExpose` have been removed. Use the canonical `Define.*` namespace instead — `Define.Prop`, `Define.Model`, `Define.Event`, `Define.Slot`, `Define.Expose`. These aliases were `@deprecated` shims; since SignalX is still pre-1.0 they are dropped outright rather than carried. (#48)

### Fixed

- **`@sigx/server-renderer`**: server-side slot construction now mirrors the client slot extractor, so server and client agree on which slots are present (previously the server exposed `default` unconditionally and never separated `slot`-prop children into named slots). Un-slotted children form the `default` slot, `slot`-prop children group into their named slots, and a slot is present only when it has content — keeping `slots.x?.() ?? fallback` consistent across SSR and client and avoiding hydration mismatches. (#42)

## [0.6.3] — 2026-06-13

Hydration-robustness patch: a structural mismatch between the server-rendered DOM and a component's first client render is now self-healing — sigx discards the abandoned SSR subtree and re-renders it on the client instead of leaving duplicate/orphaned content visible.

### Fixed

- **`@sigx/server-renderer`**: a structural hydration mismatch at the top of a component's subtree is now self-healing instead of leaving orphaned server-rendered nodes visible. When a component's first client render diverged structurally from the SSR DOM (e.g. the server rendered an empty-state placeholder but the client renders a populated list — common when client and server data differ, and acute with `lazy()` components that hydrate after a client fetch resolves), the hydrator bound the client VNode to a freshly created element but left the non-matching SSR nodes in place, so both the client tree and the abandoned server content stacked in the DOM (with an `[Hydrate] Expected element but got: …`/`got: null` warning cascade once the cursor diverged). The component hydrator now detects this top-of-subtree mismatch (the client's leading element tag differs from the element SSR produced for the component), discards the component's SSR DOM range — bounded by its trailing marker, so only that component's content is removed — and mounts the client subtree fresh in its place (React/Vue "bail to client render for this subtree" semantics). A mismatch may cost a re-mount, but it no longer leaves duplicate or unowned content. Residual: an element-level structural mismatch deep inside an already-hydrating subtree (no component boundary to bound the removable range) still falls back to mount-fresh and is not cleaned up — the high-value component-subtree case (including nested child components and the lazy/late-fetch empty-state-vs-list case) is covered. (#115)

## [0.6.2] — 2026-06-13

Stability patch: component `setup()` (and created/mounted hooks) now run untracked in both the mount and hydration paths, eliminating a class of unbounded re-render loops diagnosed in a production app; development builds turn any remaining runaway render/effect loops into actionable errors instead of a frozen page.

### Added

- **`@sigx/runtime-core` / `@sigx/reactivity`**: dev-mode runaway-loop guards. When a component's render writes reactive state that some render depends on (directly, or through a store action called mid-render), the synchronous flush used to re-queue itself forever — the page froze solid with zero feedback. Development builds now throw an actionable error instead: the render scheduler bounds each flush (a per-job re-queue counter catches ping-pong loops between existing components; a total-flush-length bound catches loops that remount fresh components each iteration), and the reactivity layer bounds each notification wave (`Runaway notification wave`) for runaway effect cascades outside the render queue. Limits sit far above anything a legitimate update produces; all checks are compiled out of production builds. Loops re-triggering on microtask cadence (each write in its own flush) remain undetectable by design. (#111)

### Fixed

- **`@sigx/runtime-core` / `@sigx/server-renderer`**: component `setup()` — and the `created`/`mounted` hooks that run during mounting — now run untracked, in both the renderer's mount path and the client hydration path. Children mount synchronously inside the parent's render effect, so every reactive read in a descendant's setup registered as a dependency of the *ancestor's* render effect — a later write to any such signal re-rendered the ancestor, remounted descendants (re-running their setups), and could re-queue the flush forever (observed as a full-page freeze in a production app after one store write). Reactive reads in setup now subscribe nothing, matching refs and mount hooks, which were already untracked; component reactivity belongs to the per-component render effect and explicit `watch`/`computed` scopes, which create their own subscriptions and are unaffected. (#111)

## [0.6.1] — 2026-06-12

Companion-alignment release: `app.runWithContext` (additive), the vite plugin's dev-mode fixes for companion packages (optimizeDeps/`ssr.noExternal`/HMR), the `sigx:ready` signal in blocking document mode, plus the post-0.6.0 packaging and registration work (dual dev/prod dists, layered directive registration, the islands runtime moving fully to `@sigx/ssr-islands`). Released as a patch so it stays inside the `>=0.6.0 <0.7.0` peer range the companion packages declare; the breaking entries below complete the 0.6 islands/directives reshuffle already coordinated with those companion releases.

### Added

- **`@sigx/runtime-core`**: `app.runWithContext(fn)` — runs `fn` with the app's context as the current DI context, so use-functions from `defineFactory`/`defineInjectable` (and `useAppContext()`) called outside component setup — router navigation guards, socket handlers, entry-scope code — resolve to the app's instances, the same ones components receive, instead of silently splitting state into the realm-level fallback. The context applies to the synchronous portion of `fn` only (re-enter after `await`); nested calls restore the previous context; behavior outside `runWithContext` is unchanged. Plugins receive the app in `install()` and can capture it to wrap their callbacks. (#101)
- **`@sigx/runtime-core`**: `registerModelProcessor(fn)` — extension tier for intrinsic-element model handling. Extension processors run before the platform processor (first returning `true` wins), so packs and apps can ADD model behaviors (custom elements, widget libraries) without replacing the platform's. `setPlatformModelProcessor` is unchanged — platform packages (DOM, Lynx, Terminal) keep registering their processor as part of platform identity. (#77)
- **all packages**: dual dist builds — every package now ships `dist/*.js` (development: runtime `process.env.NODE_ENV` checks, dev warnings, devtools hook) alongside `dist/*.prod.js` (production: warnings and the devtools integration compiled out). Bundlers pick the right one automatically through the `development`/`production` export conditions (Vite needs no configuration); resolvers without those conditions keep getting the development build, which consumer-side `NODE_ENV` defines still strip — the status quo. Plain Node SSR can opt into the stripped build with `--conditions=production`. (#67)
- **`@sigx/vite`**: `defineLibConfig` is now mode-aware — `vite build --mode prod-dist` emits the production dist (`.prod.js` suffix, `NODE_ENV` defined away) next to the default build. This is the sigx-standard mechanism; other sigx repos adopt dual dists by upgrading `@sigx/vite`, adding the second build pass, and mirroring the export-conditions map. (#67)
- **`@sigx/vite`**: `hmrPort` plugin option, plus automatic free-port selection for Vite's HMR websocket when the dev server runs in middleware mode — Vite's fixed default there (24678) collides as soon as two dev servers run on one machine: the browser connects to the *other* server's websocket, fails with a 400 token mismatch, and HMR breaks. Explicit `server.hmr` settings in the Vite config always take precedence. (#102)

### Changed (breaking)

- **`sigx` / `@sigx/runtime-core`**: the islands directive runtime moved out of core to `@sigx/ssr-islands`, which already owned the `client:*` types. Removed: the `sigx/hydration` subpath, `CLIENT_DIRECTIVE_PREFIX` / `CLIENT_DIRECTIVES` (and the `ClientDirective` / `HydrationStrategy` / `HydrationDirective` types) from the public barrel, and `filterClientDirectives` / `getHydrationDirective` / `hasClientDirective` / `serializeProps` from internals. Core's client hydrator no longer strips any directive prefix — strategy packs filter their own marker props before delegating (the existing client-plugin hooks are the interception seam). (#80)

- **`@sigx/runtime-dom`**: directive registration is layered. Standard built-in directives (`show`) register automatically via the platform side-effect entry — their JSX types are globally visible, so the runtime always resolves them. Custom and pack directives register per app with `app.directive(name, def)` (works on the client and during SSR) or globally with `registerBuiltInDirective(name, def)`. Model handling is unchanged: the DOM form model processor remains automatic (platform identity, like Lynx's). New `JSX.DirectiveAttribute<T, El>` alias types a directive's `use:*` attribute in one line. (#77, #86)
- **`sigx` / `@sigx/runtime-dom`**: the DOM form model processor now ships as its own dist entry (`@sigx/runtime-dom/platform`), named precisely in `sideEffects`; `sigx` keeps a precise `sideEffects` allowlist (its entries carry the platform import) and imports it by subpath. Packages tree-shake fully (unused `Portal`/`useHead`/`show` drop from app bundles) while platform side effects are bundler-proof — previously they survived only by entry-statement retention. (#77)
- **`@sigx/server-renderer`**: the internal lazy patching of `getSSRProps` onto built-in directives is gone — `show` now declares its own `getSSRProps`, and the hook is part of `DirectiveDefinition` in `@sigx/runtime-core` proper (directives are isomorphic). The `DirectiveDefinitionExtensions` augmentation seam remains for other extensions. (#77)

### Changed

- **`@sigx/reactivity` / `@sigx/runtime-core`**: all devtools emission paths (signal/computed/effect lifecycle events, app and component notifications, owner attribution) are gated behind `process.env.NODE_ENV !== 'production'` so production builds carry zero devtools plumbing. Devtools keep working in development builds exactly as before. (#67)

### Fixed

- **`@sigx/server-renderer`**: `renderDocument*` in `'blocking'` mode now emits the completion script (`window.__SIGX_STREAMING_COMPLETE__ = true` + the `sigx:ready` event) at the end of the body, exactly like streaming mode. Previously only streaming mode emitted it, so clients gating hydration on the flag/event (the documented pattern) never hydrated blocking-rendered pages — forms fell back to native submits. A blocking document is complete when delivered, so the signal is semantically correct; blocking output still contains no placeholders or `$SIGX_REPLACE` scripts. The fragment-level APIs (`renderToString` / `createSSR().render()`) are unchanged — they never emitted bootstrap scripts and their output stays stable. (#100)
- **`@sigx/vite`**: the HMR runtime now sets the current component instance around the setup re-run on hot updates (mirroring the renderer's mount path). Previously the re-run executed user setups with no current instance, so module-level lifecycle hooks (`onMounted`/`onUnmounted`/`onCreated`/`onUpdated` imported from `sigx`) warned `onX called outside of component setup` and silently dropped the registration — cleanups registered by the new setup body were lost, leaking listeners/subscriptions across hot updates. (#105)
- **`@sigx/vite`**: dev-mode module-instance split with companion packages. The plugin now excludes **all** `@sigx/*` packages from `optimizeDeps` — the hardcoded core list plus every `@sigx/*` dependency/devDependency enumerated from the project's `package.json` — and sets `ssr.noExternal: ['sigx', /^@sigx\//]`. Previously only the five core packages were excluded, so companions (`@sigx/store`, `@sigx/router`, `@sigx/daisyui`, …) were esbuild-prebundled into `.vite/deps` chunks carrying a **second** `@sigx/reactivity` instance — store/router signals never reached the renderer's effects (silently dead UI in dev, even with a single installed copy of every package). The same split existed server-side between the SSR module-runner graph and Node-loaded externalized packages. User-specified `optimizeDeps.exclude` / `ssr.noExternal` entries are merged with, not replaced by, the plugin's. (#102)
- **`@sigx/server-renderer` / `@sigx/runtime-dom`**: nullish and `false` values for `style` and `className` now omit the attribute entirely. SSR previously rendered `style="undefined"` for unset pass-through style props (`<div style={props.style}>`) because the `style`/`className` serialization branches ran before any null check; the client-side `patchProp` now clears the attribute for falsy values symmetrically, matching the pre-existing behavior of generic attributes. (#98)

## [0.6.0] — 2026-06-11

The SSR engine release (#61, #65): a ~5× faster streaming core measured against Vue/React/Preact, document-level rendering with an AI-agent serving mode, server-side Suspense, and ONE unified data-loading story — `useAsync`/`useStream` with automatic hydration state transfer. Breaking changes below (0.x line).

### Added

- **`sigx`**: `useAsync` — THE data primitive. `useAsync(fn)` is client-only; `useAsync(key, fn, opts)` runs on the server, serializes its resolved value under the explicit key into `window.__SIGX_ASYNC__` (page-lifetime cache, prototype-pollution-safe), restores on hydration without refetching, and dedupes per request/page by key. `AsyncState` gains `refresh()` (stale-while-revalidate; repopulates the cache); fetchers receive an `AbortSignal`; `value`/`error` are mutually exclusive; `{ throwOnError }` routes to error boundaries. (#61)
- **`sigx`**: `useStream(key, source)` — progressive text streaming for AI/LLM-token content: tokens append into the page over the initial response (`$SIGX_APPEND` text nodes, XSS-safe by construction), the final markup swaps in through the standard replacement pipeline, and the final text hydrates from the key. Text-only v1. (#61)
- **`sigx`**: `useHead` moved into core (browser-standalone: mutates `document.head`, cleans up on unmount, dedups meta incl. `charset`; SSR collects per-request via the instance seam). Import from `'sigx'`. (#61)
- **`@sigx/server-renderer`**: `renderDocument` / `renderDocumentToNodeStream` / `renderDocumentToWebStream` — the engine owns the complete HTML response: template + `<!--ssr-outlet-->`, automatic head injection (streaming previously lost collected heads), automatic state serialization (`serializeState: false` to opt out), `AbortSignal`, `onError(e, 'shell' | 'stream')`. The node variant returns `{ stream, shell }` — `shell` settles before the first byte for status-code decisions. `mode: 'blocking'` serves crawlers/AI agents complete inline content with no placeholders or streaming scripts. Entry scripts flush with the shell (downloads start immediately; module execution can't race hydration). (#61)
- **`@sigx/server-renderer`**: Suspense and `lazy()` now actually render on the server — lazy resolves inline; streaming mode emits the fallback and swaps in real content via the replacement machinery. Hydrating server-resolved Suspense content requires preloading the lazy chunk before `hydrate()`. (#61)
- **`@sigx/server-renderer`**: `SSRPlugin.onAsyncComponentResolved` may return `preScript` — script content injected BEFORE the `$SIGX_REPLACE` call (state must install before hydration listeners fire). (#61)
- **benchmarks/** workspace (not published): comparative SSR suites vs Vue/React/Preact with equivalence-verified trees, streaming TTFB harness, committed baseline, and the `pnpm bench:ssr:quick` regression guardrail. (#61)

### Changed (breaking)

- **`@sigx/server-renderer`**: `ssr.load()` and `ssr.stream()` are REMOVED — use keyed `useAsync`/`useStream` from `sigx`. `ctx.ssr` is now `{ isServer, isHydrating }` only. The signal-name serialization machinery is removed: `createTrackingSignal`, `createRestoringSignal`, `setPendingServerState`, `generateSignalKey`, `SSRSignalFn`, positional `$N` keys, and the per-component `window.__SIGX_STATE__` blob (replaced by the key-addressed `window.__SIGX_ASYNC__`). `hydrateComponent`'s signature drops the `serverState` parameter. `enableSSRHead`/`collectSSRHead` are removed (head collection is per-request on the SSRContext). `useHead` is no longer exported from `@sigx/server-renderer` — import from `'sigx'`. (#61)
- **`sigx`**: `useAsync(fn)` no longer fires its loader during SSR (it previously started it, never awaited it, and leaked an unhandled promise while baking the loading state into the HTML). Existing unkeyed call sites keep compiling; behavior on the client is unchanged. (#61)
- **`@sigx/server-renderer`**: `renderToString` of a Suspense tree now returns the awaited content instead of the fallback (the old behavior was a bug, but output changes). (#61)

### Fixed

- **`@sigx/server-renderer`**: `renderToNodeStream` was broken in the published artifact — the lib build stubbed `node:` builtins for the browser platform. (#61)
- **`@sigx/server-renderer`**: streaming responses dropped all `useHead` tags; concurrent renders could cross-contaminate head configs through module-level collection. Head handling is per-request and document-injected. (#61)
- **`@sigx/server-renderer`**: hydrating streamed async components duplicated their content — the walk mismatched on the `data-async-placeholder` wrapper and mounted a fresh copy below the SSR DOM. Hydration now descends into placeholder wrappers. (#61)
- **`@sigx/server-renderer`**: async components nested inside deferred renders (e.g. Suspense children with their own data) were silently never streamed — the replacement race loop now picks up pending work added mid-stream. (#61)
- **`@sigx/server-renderer`**: `camelToKebab('constructor')` returned `Function` through the prototype chain of a plain-object cache. (#61)
- **`sigx`**: server components' default slot dropped valid falsy children (the number `0`, `''`) — only `null`/`undefined`/booleans mean "no children" now. (#61)
- Review hardening (10 Copilot rounds on #65): prototype-pollution guards on the state blob (null-prototype target, dangerous-key rejection, own-property checks); shared keyed fetches no longer abort when their first consumer unmounts; a stale fetch settling can't evict a newer `refresh()`'s in-flight dedupe entry; `useStream` stops pulling tokens on unmount; string-mode `renderDocument` rejects on abort instead of returning truncated HTML; byte-oriented backpressure for document node streams.

### Performance

- Sync-generator render core (shared buffer + suspension protocol) replaces the per-vnode AsyncGenerator walk; component-free subtrees render through a plain recursive fast path; the sync/async double render on async pages is gone. Measured (committed baseline, i9-12900HK): string renders −9%…−45%; streaming a 10k-row table 214ms → ~41ms total with 1.7ms TTFB — fastest of sigx/Vue/React on both stream metrics. (#61)

## [0.5.0] — 2026-06-10

Foundations release for the @sigx/store redesign: real factory lifetimes in the DI layer, Topic v2 with refCount hooks and an inspection registry, working effectScope disposal, and destructuring-safe signal views. Breaking changes are called out below (0.x line).

### Added

- **`@sigx/runtime-core`**: Topic v2. `Topic<T>` now exposes `namespace`/`name` (tooling metadata), `subscriberCount`, `hasSubscribers`, and `disposed`; `createTopic` accepts `onActivate`/`onDeactivate` refCount hooks (fired on subscriberCount 0→1 and →0) so producers can pay for work only while observed. New `createTopicGroup<EventMap>({ namespace })` — a typed, lazily-created group of topics keyed by an event map. (#56)
- **`@sigx/runtime-core/inspect`** (new package entry): inspection-only topic registry for tooling — `getTopic(namespace, name)`, `listTopics(pattern?)`, `subscribeTopics(pattern, handler)` (observes existing and future matches), `onTopicCreated(handler)`. Patterns use `*` wildcards over `namespace.name`. Only topics created with a `namespace` register; `destroy()` unregisters; the registry is realm-global and deliberately `Topic<unknown>`-typed — typed app code holds `Topic<T>` references, strings are tooling metadata. (#56)
- **`@sigx/reactivity`**: `toSignal(source, key)` and `toSignals(source)` — signal-shaped live views (`{ value }`) over properties of a reactive object, so state can be destructured without losing reactivity. Reads are tracked and writes trigger through to the source. (#52)

### Changed (breaking)

- **`@sigx/runtime-core`**: `Topic.subscribe()` now throws on a destroyed topic (previously it silently re-attached a handler that could never be cleaned up), and `publish` isolates subscriber errors (a throwing handler is logged via `console.error` and no longer skips later subscribers or propagates into the publisher). `createTopic`'s `namespace`/`name` options are no longer inert. (#56)
- **`@sigx/runtime-core`**: factory lifetimes are now real. `defineFactory(setup, lifetime)` honors its lifetime argument — previously it was accepted and silently ignored, and actual behavior depended on whether `setup` declared parameters (parameterless → global singleton, with params → new instance per call). The `InstanceLifetimes` enum is replaced by the string-literal `Lifetime` type (`'singleton' | 'scoped' | 'transient'`):
  - `'singleton'` — one instance per `AppContext`, created on first resolution and disposed on `app.unmount()`. Outside any app context, falls back to one instance per JS realm.
  - `'scoped'` — the nearest instance provided via `defineProvide` in the component tree; falls back to the app-context instance when no provider exists.
  - `'transient'` — a new instance per call, auto-disposed with the calling component (or manually via `dispose()`).
  Parameterized non-transient factories honor args at first creation only ("first creation wins"). (#54)

### Fixed

- **`@sigx/runtime-core`**: singleton disposal is no longer owned by whichever component happened to resolve the instance first — previously that component's unmount disposed the shared instance while the global map kept serving the disposed corpse to later callers. App-owned instances are disposed by `app.unmount()` (via the new `AppContext.disposables`); `defineProvide`-created instances by their provider component's unmount; `app.defineProvide` instances on app unmount. (#54)
- **`@sigx/runtime-core`**: factory instances are no longer built with `{ ...result, dispose }` — the spread snapshotted accessor getters (silently breaking reactive `get foo()` returns) and dropped prototypes. `dispose` is now attached as a non-enumerable property; a setup-returned `dispose` is still delegated to, and `dispose()` is idempotent. (#54)
- **`@sigx/reactivity`**: `effectScope().stop()` now actually disposes the effects and watchers created inside `run()`. Previously the scope's cleanup list was never populated, so `stop()` silently did nothing and scoped effects kept running forever (e.g. `@sigx/store` state watchers leaked after store disposal). Nested scopes are stopped with their parent unless created detached (`effectScope(true)`). (#52)

## [0.4.9] — 2026-05-29

Restores the DOM model processor that two-way `model={…}` binding on native form elements depends on. A packaging regression had dropped it from the build, so inputs bound with `model` never received their initial `value`/`checked` — fields rendered blank even when state was populated (write-back still worked, only the initial read was lost).

### Fixed

- **`@sigx/runtime-dom`**: the platform model processor is registered in the built output again. It is installed via a side-effect-only `import './model-processor.js'` in `index.ts`, but the package's `sideEffects` field listed only `./dist/*.js` paths. The lib bundler matches `sideEffects` against *source* module ids, so without `./src/model-processor.ts` listed it tree-shook the registration away — the built `index.js` contained no `setPlatformModelProcessor` call and no `model-processor.js` chunk was emitted. As a result, native `model`-bound form elements (and every `@sigx/daisyui` component that forwards `model`) never had their initial value applied. Restored the `./src/*.ts` entries to `sideEffects` so the side-effect import survives bundling. (#34)
- **`sigx`**: restored the analogous `./src/index.ts` / `./src/jsx-runtime.ts` `sideEffects` entries on the meta-package to guard against the same class of regression. (#34)

## [0.4.8] — 2026-05-14

Follow-up to the wizard reconciler fix: a sibling bug in the same code path. Same-type patch branches were silently dropping `ref` prop changes, leaving old refs holding stale references and new refs never invoked. Also fixes an element-ref leak on unmount.

### Fixed

- **`@sigx/runtime-core`**: `patch()` now reconciles `ref` prop changes during same-type patches (both component and element branches). Previously the prop-diff loops excluded `ref`, so `<div ref={cond() ? a : b} />` or `<Child ref={whichRef()} />` would silently keep the old ref and never call the new one. The new ref now runs *after* props/slots are applied so it observes the fully-patched node. (#29)
- **`@sigx/runtime-core`**: element `unmount()` now nulls `ref.current` / calls `ref(null)`, matching the existing component-unmount behavior. Previously element refs leaked, holding stale references to removed DOM nodes. (#29)

## [0.4.7] — 2026-05-13

Fixes a renderer regression where a component's `onUnmounted` hooks silently stopped firing after any parent re-render — the second half of the sigx CLI `create` wizard bug. The previous `0.4.6` re-entrancy guard fixed one cause of the symptom; this releases the actual root cause.

### Fixed

- **`@sigx/runtime-core`**: `patch()` now copies `cleanup` from the old VNode to the new VNode in the same-type component patch branch. The `cleanup` closure is created at the end of `mountComponent` and is what `unmount()` invokes to notify plugins and run `unmountHooks`. Previously the renderer copied `_effect`, `_subTree`, `_subTreeRef`, `_slots`, and `_componentProps` but not `cleanup`, so after any parent re-render the live VNode lost its cleanup closure and the eventual unmount became a no-op. (#22)

## [0.4.6] — 2026-05-13

Fixes a re-entrant effect invocation bug that surfaced as the sigx CLI's `create` wizard rendering two steps on top of each other and refusing to finish ("folder already exists" on Enter).

### Fixed

- **`@sigx/reactivity`**: `runEffect` now guards against synchronous re-entry. When an effect's body causes the same effect to be triggered again while it is still on the call stack (e.g. a child's `onUnmounted` hook reads-then-writes the same signal during a parent's render-effect patch), the nested invocation is now ignored instead of corrupting the outer run's reactive bookkeeping. The companion `@sigx/runtime-terminal` `focus` helper that originally triggered this pattern is being hardened separately in [signalxjs/terminal](https://github.com/signalxjs/terminal); this fix is independently correct and defensive against the same pattern elsewhere.

## [0.4.5] — 2026-05-13

Fixes a hydration bug where a signal-driven component nested between two adjacent text siblings was duplicated at the end of its parent after the first reactive update.

### Fixed

- **`@sigx/server-renderer`** hydration: the `<!--t-->` text-boundary marker is now treated as a separator the cursor advances past when the next sibling is a real text node, instead of always being consumed as an empty-text placeholder. The original SSR'd DOM stays bound to its VNode, so subsequent signal updates patch in place rather than mounting fresh. (#15)
- **`@sigx/server-renderer`** hydration: when an element VNode lands on a non-element DOM cursor, hydration now forward-scans for a matching sibling and, as a last resort, creates a fresh element so `vnode.dom` is always bound — preventing later reactive patches from silently duplicating content at the end of the parent.

## [0.4.4] — 2026-05-13

Adds the runtime hook surface that `@sigx/devtools` (now in [signalxjs/devtools](https://github.com/signalxjs/devtools)) consumes. Additive and gated — no behavior change when no devtools client attaches.

### Added

- **`@sigx/reactivity`**: shared devtools hook contract installed on `globalThis.__SIGX_DEVTOOLS_HOOK__`, exported via `/internals`. New `internals` surface: `getDevtoolsHook`, `ensureDevtoolsHook`, `withoutOwnerTracking`, `getReactiveById`, plus type exports `DevtoolsHook`, `DevtoolsEventBase`, `ReactivityDevtoolsEvent`.
  - `signal()`, `computed()`, `effect()` emit creation / update / disposal events when a hook is installed.
  - `withoutOwnerTracking()` lets framework-internal reactive sub-objects (e.g. props proxies) avoid being attributed to whichever component's render effect is currently running.
- **`@sigx/runtime-core`**: re-exports the hook contract from `@sigx/reactivity/internals` and adds component-lifecycle events on top. `setCurrentInstance` mints a hook id per setup context and threads it as `instanceId` (with a `parentInstanceId` derived from `ctx.parent`). `notifyComponent*` and `handleComponentError` emit `component:created/mounted/updated/unmounted/error`. New `internals` surface: `getInstanceId`, `getParentInstanceId`, hook types.
- **`@sigx/runtime-core`** renderer: wraps the internal `signal(propsWithModels)` and `createSlots()` calls plus the prop-patch path in `withoutOwnerTracking` so child-component remounts don't leak phantom signals into the parent's reactives view.

### Internal

- `@sigx/reactivity` tsconfig target bumped to ES2021 for `WeakRef` (used by the hook's reverse id→proxy lookup).
- 14 new tests covering hook idempotency, buffering, listener errors, signal/effect/computed emissions, owner attribution, and the no-hook fast path.

## [0.4.1] — 2026-05-08

Maintenance release. No API changes.

### Internal

- `@sigx/runtime-core`, `@sigx/server-renderer`: declare `types: ["node"]` in
  tsconfig so declaration files emit cleanly under newer
  `@typescript/native-preview` releases.

## [0.4.0] — 2026-05-07

Initial public release of the SignalX (`sigx`) ecosystem on npm. Six packages published together at the same version.

### Packages

- **`sigx`** — the umbrella package most apps import from. Re-exports the public API from `@sigx/reactivity`, `@sigx/runtime-core`, and `@sigx/runtime-dom`.
- **`@sigx/reactivity`** — signals, computed, effects, `watch`, `batch`, `untrack`. Single `signal()` primitive that adapts to its input: primitives become a `.value` cell, objects become a deeply reactive Proxy you can mutate directly.
- **`@sigx/runtime-core`** — component model and renderer base shared between targets. `component`, `lazy`, `defineApp`, lifecycle (`onCreated`, `onMounted`, `onUpdated`, `onUnmounted`), DI (`injectable`), control flow (`Show`, `Switch`, `Match`), `Portal`, `Suspense`, `Fragment`, and the `Define` namespace for typed props/events/slots/models/expose.
- **`@sigx/runtime-dom`** — DOM renderer with keyed reconciliation. Signal-scoped diff: a state change only re-renders components that read the changed signals.
- **`@sigx/server-renderer`** — server-side rendering to HTML (`/server`) and matching client hydration (`/client`).
- **`@sigx/vite`** — Vite plugin for dev/build with HMR, library builds, and automatic component type generation.

### Highlights

- **One reactive primitive, two ergonomics.** `signal({...})` for direct mutation on objects/arrays; `signal(0)` for `.value`-style primitive cells.
- **TSX-first.** No template language, no SFC compiler. Set `"jsxImportSource": "@sigx/runtime-core"` in `tsconfig.json` and write components as plain TSX.
- **Two-way binding via `model={() => state.x}`** on native form elements (input/checkbox/radio/select/textarea), and on custom components via `Define.Model<T>`.
- **First-class SSR + hydration** via `@sigx/server-renderer`.
- **Tree-shakable** — packages declare `sideEffects: false` (or precise side-effect entry points where unavoidable).

### Compatibility

- Node `^20.19.0 || >=22.12.0`
- `@sigx/vite` peer-depends on `vite >=8.0.0`

[Unreleased]: https://github.com/signalxjs/core/compare/v1.1.6...HEAD
[1.1.6]: https://github.com/signalxjs/core/compare/v1.1.5...v1.1.6
[1.1.5]: https://github.com/signalxjs/core/compare/v1.1.4...v1.1.5
[1.1.4]: https://github.com/signalxjs/core/compare/v1.1.3...v1.1.4
[1.1.3]: https://github.com/signalxjs/core/compare/v1.1.2...v1.1.3
[1.1.2]: https://github.com/signalxjs/core/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/signalxjs/core/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/signalxjs/core/compare/v1.0.2...v1.1.0
[1.0.2]: https://github.com/signalxjs/core/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/signalxjs/core/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/signalxjs/core/compare/v0.15.6...v1.0.0
[0.15.6]: https://github.com/signalxjs/core/compare/v0.15.5...v0.15.6
[0.15.5]: https://github.com/signalxjs/core/compare/v0.15.4...v0.15.5
[0.15.4]: https://github.com/signalxjs/core/compare/v0.15.3...v0.15.4
[0.15.3]: https://github.com/signalxjs/core/compare/v0.15.2...v0.15.3
[0.15.2]: https://github.com/signalxjs/core/compare/v0.15.1...v0.15.2
[0.15.1]: https://github.com/signalxjs/core/compare/v0.15.0...v0.15.1
[0.15.0]: https://github.com/signalxjs/core/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/signalxjs/core/compare/v0.13.0...v0.14.0
[0.13.0]: https://github.com/signalxjs/core/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/signalxjs/core/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/signalxjs/core/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/signalxjs/core/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/signalxjs/core/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/signalxjs/core/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/signalxjs/core/compare/v0.6.3...v0.7.0
[0.6.3]: https://github.com/signalxjs/core/compare/v0.6.2...v0.6.3
[0.6.2]: https://github.com/signalxjs/core/compare/v0.6.1...v0.6.2
[0.6.1]: https://github.com/signalxjs/core/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/signalxjs/core/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/signalxjs/core/compare/v0.4.9...v0.5.0
[0.4.9]: https://github.com/signalxjs/core/compare/v0.4.8...v0.4.9
[0.4.1]: https://github.com/signalxjs/core/releases/tag/v0.4.1
[0.4.0]: https://github.com/signalxjs/core/releases/tag/v0.4.0

