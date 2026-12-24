// Hydration smoke (#377): does a PRODUCTION build actually hydrate in place,
// or did it silently fall back to a full client re-render?
//
// Run after `pnpm build`:  pnpm smoke:hydration
//
// Hydration has no observable success signal in a prod dist: both mismatch
// warnings are `__DEV__`-gated, so they are stripped from every prod build.
// A page that bailed still WORKS — it just threw away everything SSR was
// for — so the failure is invisible to CI, to a smoke test, and to a user.
// #367 cost a day of repro harnesses for exactly this reason: there was no
// way to simply ask whether a page hydrated.
//
// THE ORACLE. SSR emits a trailing `<!--$c:N-->` marker per component. The
// structural-mismatch bail calls `removeSSRRange`, which deletes a whole DOM
// range INCLUDING the nested markers inside it. So:
//
//   every marker in the served HTML is still in the live DOM
//     ⟹ no server-rendered range was discarded
//
// Direction matters. This is a SUBSET check, not an equality check: markers
// may legitimately be ADDED after first paint, because a streamed boundary's
// `$SIGX_REPLACE` splices in server-rendered content that the served document
// only carried as a placeholder (measured on spa-ssr `/about`: 3 served, 5
// live — both correct). Markers may never go MISSING.
//
// The one legitimate way to lose a marker is a streaming placeholder: its
// fallback content is replaced wholesale when the real content streams in, so
// markers inside `[data-async-placeholder]` are excluded from the required
// set. That exclusion is only sound if the stream actually landed, so every
// placeholder is separately required to have RESOLVED — `$SIGX_REPLACE`
// dispatches `sigx:async-ready` on it, recorded here from an init script that
// runs before any page script. Without that, a boundary that never resolved
// would silently shrink the required set instead of failing.
//
// `#app._vnode` is the second half: it proves the HYDRATOR ran, as opposed to
// a plain client mount that produces a working-but-not-hydrated page. It is
// only meaningful for the root-walk strategy — islands and resume deliberately
// never walk the root, so those apps prove liveness by interaction instead.
//
// WHAT THIS CATCHES, verified by injection (diverge a component's root tag
// between server and client with `typeof document !== 'undefined'`, rebuild,
// re-run):
//
//   - A bail that discards a range CONTAINING a component. Making the
//     fragment-rooted `Home` element-rooted and diverging its tag produced
//     `spa-ssr /: 3 required, 2 live, MISSING $c:3` — the nested StatsCard
//     marker went down with the discarded range. That is the whole-subtree /
//     whole-page class this gate exists for.
//
//   - NOT a bail whose discarded range contains no nested component. Doing
//     the same to `Counter`, a leaf, discarded and re-mounted its DOM with
//     every assertion still green: the range held no marker to lose. The
//     oracle observes components, not nodes. Leaf-level orphaning is the
//     unit suites' job (`hydrate-mismatch-cleanup`), not this gate's.
import { execSync, spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build } from 'vite';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

// A real-Chrome UA: the examples' `isBot` regex matches /headless/, and a bot
// gets the blocking document — a different code path with nothing to hydrate.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
    + '(KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36';

let failures = 0;

function assert(cond, message) {
    if (cond) {
        console.log(`  ✔ ${message}`);
    } else {
        failures++;
        console.error(`  ❌ ${message}`);
    }
}

/**
 * Collect the marker evidence for the current page: the ids SSR served
 * (re-fetched and parsed WITHOUT executing it) versus the ids live in the
 * DOM after hydration.
 */
const COLLECT = `(async () => {
    const markerIds = (doc, root) => {
        const ids = [];
        const it = doc.createNodeIterator(root, NodeFilter.SHOW_COMMENT);
        for (let n; (n = it.nextNode());) {
            if (n.data.startsWith('$c:')) ids.push(n.data);
        }
        return ids;
    };

    const app = document.getElementById('app');
    if (!app) return { error: 'no #app in the live document' };

    // DOMParser gives an apples-to-apples comparison: it builds real comment
    // nodes and does NOT execute the streamed $SIGX_REPLACE scripts, so this
    // is the document as SSR sent it. (A regex over the raw text would also
    // count markers that appear escaped inside those script payloads.)
    const doc = new DOMParser().parseFromString(
        await (await fetch(location.href)).text(), 'text/html'
    );
    const servedApp = doc.getElementById('app');
    if (!servedApp) return { error: 'no #app in the served document' };

    // Markers inside a streaming placeholder belong to the FALLBACK, which is
    // replaced wholesale when the real content arrives — not evidence of a bail.
    const inPlaceholder = new Set();
    for (const ph of servedApp.querySelectorAll('[data-async-placeholder]')) {
        for (const id of markerIds(doc, ph)) inPlaceholder.add(id);
    }
    const served = markerIds(doc, servedApp);

    // Which boundaries streamed in: $SIGX_REPLACE dispatches sigx:async-ready
    // on the placeholder, collected by the init script.
    const resolved = window.__sigxResolved ?? new Set();
    const placeholders = [...app.querySelectorAll('[data-async-placeholder]')]
        .map((ph) => ph.getAttribute('data-async-placeholder'));

    return {
        served,
        required: served.filter((id) => !inPlaceholder.has(id)),
        live: markerIds(document, app),
        placeholders,
        unresolved: placeholders.filter((id) => !resolved.has(id)),
        hydratorRan: !!app._vnode
    };
})()`;

/** Multiset difference: ids required by the served document that the live DOM lost. */
function missingMarkers(required, live) {
    const pool = [...live];
    const missing = [];
    for (const id of required) {
        const at = pool.indexOf(id);
        if (at === -1) missing.push(id);
        else pool.splice(at, 1);
    }
    return missing;
}

async function assertMarkerSurvival(page, label) {
    const ev = await page.evaluate(COLLECT);
    if (ev.error) {
        failures++;
        console.error(`  ❌ ${label}: ${ev.error}`);
        return ev;
    }

    const missing = missingMarkers(ev.required, ev.live);
    const excluded = ev.served.length - ev.required.length;
    assert(
        missing.length === 0,
        `${label}: every server-rendered range survived hydration `
        + `(${ev.required.length} required, ${ev.live.length} live`
        + `${excluded ? `, ${excluded} excluded as streaming fallback` : ''}`
        + `${missing.length ? `, MISSING ${missing.join(' ')}` : ''})`
    );

    // The exclusion above is only sound for a boundary that actually streamed
    // in; an unresolved one would quietly shrink the required set.
    if (ev.placeholders.length > 0) {
        assert(
            ev.unresolved.length === 0,
            `${label}: every streaming boundary resolved `
            + `(${ev.placeholders.length} placeholder(s)`
            + `${ev.unresolved.length ? `, UNRESOLVED ${ev.unresolved.join(' ')}` : ''})`
        );
    }
    return ev;
}

/**
 * Wait for every streaming boundary on the page to have landed, then give
 * hydration a beat. A boundary that never resolves is not waited out forever —
 * it falls through and fails the resolution assertion, which is the honest
 * report.
 */
async function settle(page, timeoutMs = 10000) {
    await page.waitForFunction(
        () => {
            const resolved = window.__sigxResolved ?? new Set();
            return [...document.querySelectorAll('[data-async-placeholder]')]
                .every((ph) => resolved.has(ph.getAttribute('data-async-placeholder')));
        },
        undefined,
        { timeout: timeoutMs }
    ).catch(() => { /* reported by the resolution assertion */ });
    await page.waitForTimeout(300);
}

async function waitForServer(url, timeoutMs = 20000) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        try {
            // A response is not enough — an error page would send the browser
            // to a document with nothing to hydrate, failing obscurely later.
            const res = await fetch(url, { headers: { 'user-agent': UA } });
            if (res.ok) return;
        } catch { /* not listening yet */ }
        if (Date.now() > deadline) throw new Error(`server did not serve ${url} within ${timeoutMs}ms`);
        await new Promise((r) => setTimeout(r, 250));
    }
}

/** Build an example, serve its production output, and drive it in Chrome. */
async function withApp({ filter, dir, port }, drive) {
    console.log(`\n[hydration-smoke] building ${filter}…`);
    execSync(`pnpm --filter ${filter} build`, { cwd: repoRoot, stdio: 'inherit' });

    const server = spawn(
        process.execPath,
        ['--conditions', 'production', 'server.mjs'],
        {
            cwd: join(repoRoot, dir),
            env: { ...process.env, NODE_ENV: 'production', PORT: String(port) },
            // Inherit stdout: a piped-but-undrained stream deadlocks the child.
            stdio: ['ignore', 'inherit', 'inherit']
        }
    );

    const origin = `http://localhost:${port}`;
    try {
        await waitForServer(`${origin}/`);
        const browser = await chromium.launch();
        try {
            const page = await browser.newPage({ userAgent: UA });
            page.on('pageerror', (e) => {
                failures++;
                console.error(`  ❌ uncaught page error: ${e.message}`);
            });
            // Before any page script: record which streamed boundaries land.
            // The event bubbles from the placeholder, and document exists
            // from the start, so nothing is missed.
            await page.addInitScript(() => {
                window.__sigxResolved = new Set();
                document.addEventListener('sigx:async-ready', (e) => {
                    window.__sigxResolved.add(String(e.detail.id));
                });
            });
            await drive(page, origin);
        } finally {
            await browser.close();
        }
    } finally {
        server.kill('SIGTERM');
    }
}

// ---- The root-walk strategy: spa-ssr ----------------------------------
// Plain hydration, no strategy pack. `/` is a static route; `/about` streams
// a deferred boundary, which is where the subset direction earns its keep.
await withApp({ filter: '@sigx/spa-ssr-example', dir: 'examples/spa-ssr', port: 4491 },
    async (page, origin) => {
        console.log('\n[hydration-smoke] spa-ssr (root walk)');

        // `/router-stream` is deliberately NOT in this loop — it gets one
        // navigation in the dedicated block below, which makes the same two
        // assertions plus its own.
        for (const route of ['/', '/about', '/counter', '/data']) {
            await page.goto(origin + route, { waitUntil: 'load', timeout: 20000 });
            await settle(page);

            const ev = await assertMarkerSurvival(page, `spa-ssr ${route}`);
            assert(ev.hydratorRan, `spa-ssr ${route}: the hydrator ran (#app._vnode set)`);
        }

        // ---- The streamed router shape (#492) ---------------------------
        //
        // `/router-stream` is the one route whose page component's ENTIRE
        // render is a streamed region, reached through pass-through ancestors
        // — the shape every real router app has, and the one the marker
        // oracle above is blind to. A component left with a wrong (or null)
        // `dom` still renders a perfect first paint; it only fails on the
        // NEXT patch, so nothing short of navigating away can see it. That is
        // what #478 shipped as fixed and #492 found still broken.
        await page.goto(origin + '/router-stream', { waitUntil: 'load', timeout: 20000 });
        await settle(page);

        const rsEv = await assertMarkerSurvival(page, 'spa-ssr /router-stream');
        assert(rsEv.hydratorRan, 'spa-ssr /router-stream: the hydrator ran (#app._vnode set)');

        // Content the LAYOUT renders after the routed page is hydrated in
        // place, once. Pre-#492 the layout descended into the placeholder and
        // mounted a second copy of it inside the wrapper.
        assert(
            (await page.locator('.rs-after').count()) === 1,
            'spa-ssr /router-stream: layout content after the routed page is not duplicated'
        );
        assert(
            (await page.locator('[data-async-placeholder] .rs-after').count()) === 0,
            'spa-ssr /router-stream: layout content is not re-parented into the placeholder'
        );
        assert(
            (await page.locator('.rs-tail').count()) === 1,
            'spa-ssr /router-stream: the streamed region\'s own content is rendered once'
        );

        // Navigate away and back. Uncaught `parentNode of null` — the reported
        // #478 crash — is picked up by the page-level `pageerror` handler.
        await page.locator('nav a', { hasText: 'Counter' }).first().click();
        await page.waitForTimeout(300);
        assert(
            (await page.locator('.rs-tail').count()) === 0,
            'spa-ssr /router-stream: leaving the route unmounts the streamed region'
        );
        // Nothing may be left living inside the dead placeholder: it survives
        // an unmount by design, and `display: contents` hides it from layout
        // but NOT from `#app > div`-style selectors, so a route re-parented
        // into it is a real styling bug.
        assert(
            (await page.locator('[data-async-placeholder] *').count()) === 0,
            'spa-ssr /router-stream: the next route mounts outside the dead placeholder'
        );

        await page.locator('nav a', { hasText: 'Router stream' }).first().click();
        await page.waitForTimeout(300);
        assert(
            (await page.locator('.rs-tail').count()) === 1,
            'spa-ssr /router-stream: navigating back re-mounts the region once'
        );

        // Liveness, and the strongest statement of "in place": the node that
        // reacts is the SAME node the server sent, not a client-mounted
        // replacement that happens to look identical.
        await page.goto(origin + '/counter', { waitUntil: 'load', timeout: 20000 });
        const value = await page.locator('.card strong').first().elementHandle();
        assert(value != null, 'spa-ssr /counter: the server rendered the counter');
        if (value) {
            assert(
                (await value.textContent())?.trim() === '0',
                'spa-ssr /counter: the server rendered count: 0'
            );
            await page.locator('button', { hasText: 'Increment' }).first().click();
            const inPlace = await page
                .waitForFunction((el) => el.textContent.trim() === '1', value, { timeout: 10000 })
                .then(() => true, () => false);
            assert(inPlace, 'spa-ssr /counter: the server-rendered node updated IN PLACE (same DOM node)');
        }
        await assertMarkerSurvival(page, 'spa-ssr /counter after interaction');
    });

// ---- The boundary/scheduler path: islands ------------------------------
// Markers are consumed differently here — the boundary table keys off marker
// ids, and hydration happens per strategy, long after load. `?deferred` is
// the variant where nothing can fire until an interaction, so it separates
// "survived load" from "survived deferred hydration".
await withApp({ filter: '@sigx/ssr-islands-example', dir: 'examples/ssr-islands', port: 4492 },
    async (page, origin) => {
        console.log('\n[hydration-smoke] ssr-islands (boundary scheduling)');

        for (const route of ['/', '/?deferred']) {
            await page.goto(origin + route, { waitUntil: 'load', timeout: 20000 });
            await settle(page);
            await assertMarkerSurvival(page, `islands ${route}`);
        }

        // Deferred hydration is the half that matters here: an island that
        // hydrates long after load — through the boundary table, keyed on
        // marker ids — must not discard its server-rendered DOM either.
        //
        // The page is on ?deferred, where nothing has hydrated yet. Retry the
        // input rather than typing once: the event that WAKES a
        // client:interaction island is deliberately not replayed, and the
        // wake-up loads a chunk, so the first keystrokes can land before the
        // handler exists. Retrying converges the moment hydration completes —
        // no sleep long enough to be safe and short enough to be quick.
        const echo = page.locator('.card input').first();
        await echo.click();
        let live = false;
        for (let attempt = 0; attempt < 20 && !live; attempt++) {
            await echo.fill('');
            await echo.fill('resumed!');
            live = await page
                .waitForFunction(() => document.body.textContent.includes('RESUMED!'),
                    undefined, { timeout: 500 })
                .then(() => true, () => false);
        }
        assert(live, 'islands ?deferred: the client:interaction island hydrated and is live');
        await assertMarkerSurvival(page, 'islands ?deferred after deferred hydration');

        // And the default variant, where client:load/idle islands hydrate at
        // load: the counter must increment through the server-rendered node.
        await page.goto(origin + '/', { waitUntil: 'load', timeout: 20000 });
        const plus = page.locator('button', { hasText: '+1' }).first();
        await plus.click();
        const counted = await page
            .waitForFunction(
                () => [...document.querySelectorAll('strong')].some((el) => el.textContent === '1'),
                undefined,
                { timeout: 10000 }
            )
            .then(() => true, () => false);
        assert(counted, 'islands /: the client:load island is interactive');
        await assertMarkerSurvival(page, 'islands / after interaction');
    });

// ---- Bound inputs (#827) ------------------------------------------------
// Not hydration, but it needs the same real browser: happy-dom neither knows
// that a value was typed (`tooShort`) nor keeps a number field's text that is
// no number.
{
    console.log('\n[hydration-smoke] bound inputs');
    const entry = '\0inputs';
    const { output } = await build({
        configFile: false,
        root: repoRoot,
        logLevel: 'warn',
        resolve: { alias: { sigx: join(repoRoot, 'packages/sigx/dist/sigx.prod.js') } },
        plugins: [{
            name: 'inputs-entry',
            resolveId: (id) => (id === 'inputs' ? entry : null),
            load: (id) => (id === entry ? `
                import { component, jsx, render, signal } from 'sigx';
                const s = window.state = signal({ text: '', count: 1, upper: '' });
                const App = component(() => () => jsx('form', {
                    onSubmit: (e) => { e.preventDefault(); window.sent = true; },
                    children: [
                        jsx('input', { id: 'text', minlength: 3, model: () => s.text }),
                        jsx('input', { id: 'count', type: 'number', model: () => s.count }),
                        jsx('input', { id: 'upper', value: s.upper, onInput: (e) => { s.upper = e.target.value.toUpperCase(); } }),
                        jsx('button', { children: 'send' })
                    ]
                }));
                render(jsx(App, {}), document.getElementById('app'));` : null)
        }],
        build: { write: false, modulePreload: false, rollupOptions: { input: 'inputs' } }
    });

    const browser = await chromium.launch();
    try {
        const page = await browser.newPage();
        page.on('pageerror', (e) => {
            failures++;
            console.error(`  ❌ uncaught page error: ${e.message}`);
        });
        await page.setContent('<div id="app"></div>');
        await page.addScriptTag({ type: 'module', content: output[0].code });
        const badInput = () => page.locator('#count').evaluate((el) => el.validity.badInput);

        await page.locator('#text').pressSequentially('ab');
        assert(await page.locator('#text').evaluate((el) => el.validity.tooShort), 'a typed text below minlength is tooShort');
        await page.locator('button').click();
        assert(!(await page.evaluate(() => window.sent)), 'a form with a text that is too short is not sent');
        await page.locator('#text').press('End');
        await page.locator('#text').press('ArrowLeft');
        await page.locator('#text').pressSequentially('XY');
        assert(await page.locator('#text').inputValue() === 'aXYb', 'the cursor stays when typing in the middle');
        await page.locator('button').click();
        assert(await page.evaluate(() => window.sent === true), 'the form is sent once the text is long enough');

        await page.locator('#upper').pressSequentially('ab');
        assert(await page.locator('#upper').inputValue() === 'AB', 'a model that changes the text corrects the input');

        for (const empty of ['undefined', "''"]) {
            await page.evaluate('state.count = 1');
            await page.locator('#count').press('ControlOrMeta+a');
            await page.locator('#count').pressSequentially('1e');
            assert(await badInput(), 'number: a text that is no number yet is not wiped');
            await page.evaluate(`state.count = ${empty}`);
            assert(!(await badInput()), `number: setting the model to ${empty} clears that text`);
        }
    } finally {
        await browser.close();
    }
}

if (failures > 0) {
    console.error(`\n❌ hydration-smoke: ${failures} assertion(s) failed`);
    process.exit(1);
}
console.log('\n✅ hydration-smoke: every server-rendered range survived hydration');
process.exit(0);
