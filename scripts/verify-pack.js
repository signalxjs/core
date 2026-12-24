#!/usr/bin/env node

/**
 * SignalX - Pre-publish pack smoke test
 *
 * Catches packaging bugs that lint/typecheck/test miss:
 *   - missing files in `files` array
 *   - broken `exports` map
 *   - unresolved `workspace:^` ranges
 *   - dist/ produced by stale builds
 *
 * What it does:
 *   1. Build the publishable packages (delegates to `pnpm run build`).
 *   2. `pnpm pack` each package into a temp dir — every package in
 *      scripts/packages.js, the same list publish.js ships (#363).
 *   3. Read each tarball's package.json and FAIL if any dependency range is
 *      still `workspace:` / `catalog:` — such a manifest is uninstallable for
 *      every consumer the moment it reaches the registry.
 *   4. Spin up a minimal scratch project with file: deps to those tarballs.
 *   5. Build it with vite to prove the published shape actually works, and
 *      import every runtime export subpath of every tarball under Node (dev +
 *      production conditions) to prove the export maps resolve and the dist
 *      files evaluate. The subpath list is derived from the packed manifests.
 *
 * Usage:
 *   node scripts/verify-pack.js
 *
 * No flags. Exits non-zero on any failure.
 */

import { execSync } from 'child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { gunzipSync } from 'zlib';
import { PACKAGES, rootDir, assertPackagesComplete, findUnresolvedRanges } from './packages.js';

/**
 * Export subpaths that are never imported under Node:
 *   - `./internals` — the cross-package private seam (#416 guard test
 *     rejects it from packs), not a consumer entry.
 * Everything else a tarball's `exports` map exposes with a runtime condition
 * is imported — see `runtimeEntries()`.
 */
const SKIPPED_SUBPATHS = new Set(['./internals']);

const sandbox = join(tmpdir(), `sigx-verify-pack-${Date.now()}`);
const tarballDir = join(sandbox, 'tarballs');
const appDir = join(sandbox, 'app');

function run(cmd, opts = {}) {
    console.log(`$ ${cmd}${opts.cwd ? `  (in ${opts.cwd})` : ''}`);
    execSync(cmd, { stdio: 'inherit', ...opts });
}

function step(label) {
    console.log(`\n▶  ${label}`);
}

function readJson(path) {
    return JSON.parse(readFileSync(path, 'utf-8'));
}

function packPackage(pkgPath) {
    const pkgFullPath = join(rootDir, pkgPath);
    const pkgJson = readJson(join(pkgFullPath, 'package.json'));
    const before = new Set(existsSync(pkgFullPath) ? readdirSync(pkgFullPath) : []);
    run('pnpm pack --pack-destination ' + JSON.stringify(tarballDir), { cwd: pkgFullPath });
    // Don't try to capture output — just find the newest tgz that matches the package name.
    const tarballs = readdirSync(tarballDir).filter((f) => f.endsWith('.tgz'));
    const safeName = pkgJson.name.replace('@', '').replace('/', '-');
    const match = tarballs.find((f) => f.startsWith(safeName));
    if (!match) {
        throw new Error(`Could not find tarball for ${pkgJson.name} in ${tarballDir}`);
    }
    return { name: pkgJson.name, version: pkgJson.version, tarball: join(tarballDir, match) };
}

/** Read a NUL-terminated field out of a 512-byte tar header. */
function tarField(header, start, length) {
    const raw = header.subarray(start, start + length).toString('utf-8');
    const nul = raw.indexOf('\0');
    return nul === -1 ? raw : raw.slice(0, nul);
}

/**
 * Pull `package/package.json` out of a packed tarball without shelling out to
 * `tar` (not on every Windows PATH) or adding a dependency. A tar stream is a
 * sequence of 512-byte headers each followed by the entry's data padded to a
 * 512-byte boundary; two zero blocks end it. npm/pnpm pack always root the
 * archive at `package/`.
 */
function readPackageJsonFromTarball(tarball) {
    const buf = gunzipSync(readFileSync(tarball));
    let offset = 0;
    while (offset + 512 <= buf.length) {
        const header = buf.subarray(offset, offset + 512);
        if (header.every((b) => b === 0)) break;
        const name = tarField(header, 0, 100);
        const prefix = tarField(header, 345, 155);
        const size = parseInt(tarField(header, 124, 12).trim() || '0', 8);
        const typeflag = header[156];
        const path = prefix ? `${prefix}/${name}` : name;
        const dataStart = offset + 512;
        // typeflag '0' or NUL = regular file (skip pax/long-name pseudo entries).
        if (path === 'package/package.json' && (typeflag === 0x30 || typeflag === 0)) {
            return JSON.parse(buf.subarray(dataStart, dataStart + size).toString('utf-8'));
        }
        offset = dataStart + Math.ceil(size / 512) * 512;
    }
    throw new Error(`${tarball}: no package/package.json entry in the tarball`);
}

/**
 * The manifest that reaches the registry is the one INSIDE the tarball, not
 * the one on disk — pnpm rewrites `workspace:^` on the way in, so this is the
 * only place the rewrite can be checked. Throws on the first dirty package,
 * listing every offending range.
 */
function assertRangesResolved(packed) {
    for (const p of packed) {
        const { manifest } = p;
        if (manifest.name !== p.name) {
            throw new Error(`${p.tarball}: tarball manifest is ${manifest.name}, expected ${p.name}`);
        }
        const dirty = findUnresolvedRanges(manifest);
        if (dirty.length > 0) {
            const lines = dirty.map((d) => `${d.field}.${d.name} = ${JSON.stringify(d.range)}`);
            throw new Error(
                `${p.name}@${p.version} would publish with unresolved ranges — ` +
                `a consumer cannot install it:\n     ${lines.join('\n     ')}`
            );
        }
    }
}

/**
 * The 1.0 dependency shape (rfc-1.0 §3.2): `sigx` brings the singletons in,
 * every other package PEERS on what it needs from the family, and the peer
 * range a tarball carries is the caret on the version packed beside it —
 * `^1.0.0`, wide enough to dedupe. In the repo the peers are `workspace:^`,
 * which pnpm rewrites on pack; this asserts the result, so a `*` (what the
 * plugin and the adapters shipped before 1.0 — matches anything, dedupes
 * nothing) or a hand-written narrow range can never come back.
 */
function assertFamilyPeersCaret(packed) {
    const versions = new Map(packed.map((p) => [p.name, p.version]));
    for (const p of packed) {
        const peers = p.manifest.peerDependencies ?? {};
        const bad = Object.entries(peers)
            .filter(([name]) => versions.has(name))
            .filter(([name, range]) => range !== `^${versions.get(name)}`)
            .map(([name, range]) => `peerDependencies.${name} = ${JSON.stringify(range)} (expected "^${versions.get(name)}")`);
        if (bad.length > 0) {
            throw new Error(
                `${p.name}@${p.version} peers on the sigx family with a range that is not the packed caret:\n` +
                `     ${bad.join('\n     ')}`
            );
        }
    }
}

/**
 * Every import specifier the packed tarballs expose at runtime, derived from
 * each manifest's `exports` map so the list can never lag a new subpath:
 * `.` and `./x` keys whose target is a plain path or carries any condition
 * other than `types` (a types-only key such as `@sigx/vite/client` has
 * nothing to load), minus `SKIPPED_SUBPATHS` and pattern keys (`./*`).
 */
function runtimeEntries(packed) {
    const entries = [];
    for (const { name, manifest } of packed) {
        const exportsMap = manifest.exports;
        if (!exportsMap || (typeof exportsMap !== 'string' && typeof exportsMap !== 'object')) {
            throw new Error(`${name}: tarball manifest has no exports map`);
        }
        // Normalize the three valid shapes to a subpath map. A string is the
        // root target; a "bare conditions object" (`{ import, types }`, no
        // key starting with '.') is the root's conditions — Node forbids
        // mixing the two forms, so one '.'-prefixed key means subpath form.
        const map =
            typeof exportsMap === 'string' || !Object.keys(exportsMap).some((k) => k.startsWith('.'))
                ? { '.': exportsMap }
                : exportsMap;
        for (const [key, target] of Object.entries(map)) {
            if (!key.startsWith('.')) continue;
            if (key.includes('*') || SKIPPED_SUBPATHS.has(key)) continue;
            const conditions = typeof target === 'string' ? ['import'] : Object.keys(target ?? {});
            if (!conditions.some((c) => c !== 'types')) continue;
            entries.push(key === '.' ? name : `${name}/${key.slice(2)}`);
        }
    }
    return entries;
}

/**
 * What a component library built on the tarballs hands ITS users (#776).
 *
 * `compound()` returns an intersection, so tsc writes the factory's call
 * signature out in the library's .d.ts instead of naming `ComponentFactory`.
 * A recursive type it cannot name there is expanded and cut off with
 * `/*elided*\/ any`, which silently stops checking children. Source-aliased
 * tests cannot see this: it only exists in emitted declarations.
 */
function checkLibraryDeclarations() {
    const libDir = join(appDir, 'lib');
    const useDir = join(appDir, 'lib-use');
    mkdirSync(join(libDir, 'src'), { recursive: true });
    mkdirSync(useDir, { recursive: true });

    const compilerOptions = readJson(join(appDir, 'tsconfig.json')).compilerOptions;
    writeFileSync(
        join(libDir, 'tsconfig.json'),
        JSON.stringify({
            compilerOptions: {
                ...compilerOptions,
                jsxImportSource: 'sigx',
                declaration: true,
                emitDeclarationOnly: true,
                rootDir: 'src',
                outDir: 'dist',
            },
            include: ['src'],
        })
    );
    // One library per entry a package can import from: each must name the type.
    const entries = { sigx: 'sigx', core: '@sigx/runtime-core' };
    for (const [file, spec] of Object.entries(entries)) {
        writeFileSync(
            join(libDir, 'src', `${file}.ts`),
            [
                `import { component, compound, type Define } from '${spec}';`,
                "type RowProps = Define.Prop<'label', string> & Define.Slot<'default', { index: number }>;",
                "type BoxProps = Define.Slot<'default'>;",
                'const _Row = component<RowProps>((ctx) => () => ctx.slots.default?.({ index: 1 }) ?? undefined);',
                'const _Box = component<BoxProps>((ctx) => () => ctx.slots.default?.() ?? undefined);',
                'export const Row = compound(_Row, { Box: _Box });',
                'export const Box = compound(_Box, { Row: _Row });',
                '',
            ].join('\n')
        );
    }
    run('npx tsc -p lib/tsconfig.json', { cwd: appDir });

    for (const file of Object.keys(entries)) {
        const dts = readFileSync(join(libDir, 'dist', `${file}.d.ts`), 'utf8');
        if (dts.includes('elided')) {
            throw new Error(`${file}.d.ts: a recursive type was expanded and elided to any:\n${dts}`);
        }
        if (!/children\?: .*\bSlotContent</.test(dts)) {
            throw new Error(`${file}.d.ts: children is not typed by a reference to SlotContent:\n${dts}`);
        }
        writeFileSync(
            join(useDir, `${file}.tsx`),
            [
                `import { Row, Box } from '../lib/dist/${file}.js';`,
                'type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;',
                'export const inferred = <Row label="x"><span />{(p) => {',
                '    const typed: Same<typeof p, { index: number }> = true;',
                '    return <b>{String(typed && p.index)}</b>;',
                '}}</Row>;',
                "export const content = <Box>text{[1, null, [<i />, 'nested']]}</Box>;",
                '// @ts-expect-error a symbol is not slot content',
                'export const symbol = <Box>{[Symbol()]}</Box>;',
                '// @ts-expect-error the slot declares { index: number }',
                'export const wrong = <Row label="x"><span />{(p: { nope: string }) => p.nope}</Row>;',
                '',
            ].join('\n')
        );
    }
    writeFileSync(
        join(useDir, 'tsconfig.json'),
        JSON.stringify({ compilerOptions: { ...compilerOptions, jsxImportSource: 'sigx', noEmit: true }, include: ['.'] })
    );
    run('npx tsc -p lib-use/tsconfig.json', { cwd: appDir });
}

/**
 * A resumable page loads only its loader until the first interaction (#838).
 * Checked here and not only by `smoke:resume`, because the example resolves the
 * packages to `packages/*\/dist`: what depends on a `node_modules/` path in a
 * consumer's build never shows there.
 */
function checkResumeEntry() {
    const dir = join(appDir, 'resume');
    mkdirSync(join(dir, 'src'), { recursive: true });
    writeFileSync(join(dir, 'index.html'), '<div id="app"></div><script type="module" src="/src/entry.ts"></script>\n');
    writeFileSync(join(dir, 'src', 'entry.ts'), "import 'virtual:sigx-resume/entry';\n");
    writeFileSync(
        join(dir, 'src', 'Counter.tsx'),
        [
            "import { component } from 'sigx';",
            'export const Counter = component((ctx) => {',
            '    const count = ctx.signal(0);',
            '    return () => <button onClick={() => count.value++}>{count.value}</button>;',
            '});',
            '',
        ].join('\n')
    );
    writeFileSync(
        join(dir, 'vite.config.ts'),
        [
            "import sigx from '@sigx/vite';",
            "import { sigxResume } from '@sigx/vite/resume';",
            "export default { plugins: [sigx(), sigxResume()], build: { manifest: true }, oxc: { jsx: { runtime: 'automatic', importSource: 'sigx' } } };",
            '',
        ].join('\n')
    );
    run('npx vite build resume', { cwd: appDir });

    const manifest = readJson(join(dir, 'dist', '.vite', 'manifest.json'));
    const code = (key) => readFileSync(join(dir, 'dist', manifest[key].file), 'utf-8');
    const loaded = new Set();
    const load = (key) => {
        if (loaded.has(key)) return;
        loaded.add(key);
        for (const next of manifest[key].imports ?? []) load(next);
    };
    load('index.html');
    const scripts = Object.keys(manifest).filter((key) => manifest[key].file.endsWith('.js'));
    for (const marker of ['__SIGX_REACTIVITY__', '__SIGX_RUNTIME_CORE__']) {
        const holders = scripts.filter((key) => code(key).includes(marker));
        if (holders.length !== 1) {
            throw new Error(`resume app: ${holders.length} chunks contain "${marker}", expected 1 (${holders.join(', ')})`);
        }
        if (loaded.has(holders[0])) {
            throw new Error(`resume app: the page loads the runtime at start: ${[...loaded].map((key) => manifest[key].file).join(', ')}`);
        }
    }
    console.log(`   ✔ a resumable page starts with ${[...loaded].map((key) => manifest[key].file).join(', ')} only`);
}

function main() {
    step(`Sandbox: ${sandbox}`);
    mkdirSync(tarballDir, { recursive: true });
    mkdirSync(appDir, { recursive: true });

    step('Build all packages');
    run('pnpm run build', { cwd: rootDir });

    step('Pack each publishable package');
    // The list is shared with publish.js and cross-checked against packages/*
    // on disk, so nothing publishable can escape verification again (#363).
    assertPackagesComplete();
    const packed = PACKAGES.map(packPackage);
    for (const p of packed) {
        // The manifest INSIDE the tarball is the one the registry will serve.
        p.manifest = readPackageJsonFromTarball(p.tarball);
        console.log(`   📦 ${p.name}@${p.version}  →  ${p.tarball}`);
    }

    step('Assert every packed manifest has workspace:/catalog: ranges resolved');
    assertRangesResolved(packed);

    step('Assert every peer on the sigx family is the caret on the packed version');
    assertFamilyPeersCaret(packed);
    console.log(`   ✔ ${packed.length} tarball manifests clean`);

    step('Create scratch app');
    // Minimal vite + sigx app: import from `sigx`, render a counter, build with vite.
    const deps = Object.fromEntries(
        packed.map((p) => [p.name, `file:${p.tarball.replace(/\\/g, '/')}`])
    );
    const appPkg = {
        name: 'sigx-pack-smoke',
        version: '0.0.0',
        private: true,
        type: 'module',
        scripts: { build: 'vite build' },
        dependencies: deps,
        devDependencies: {
            vite: readJson(join(rootDir, 'package.json')).devDependencies.vite,
            typescript: readJson(join(rootDir, 'package.json')).devDependencies.typescript,
        },
    };
    writeFileSync(join(appDir, 'package.json'), JSON.stringify(appPkg, null, 2));

    writeFileSync(
        join(appDir, 'tsconfig.json'),
        JSON.stringify(
            {
                compilerOptions: {
                    target: 'ES2022',
                    module: 'ESNext',
                    moduleResolution: 'Bundler',
                    jsx: 'react-jsx',
                    jsxImportSource: '@sigx/runtime-core',
                    strict: true,
                    esModuleInterop: true,
                    // false on purpose: the tarballs' emitted .d.ts are what is
                    // under test. runtime-core's dist/index.d.ts carried a
                    // dangling side-effect import for months, hidden by every
                    // skipLibCheck in the repo (#529).
                    skipLibCheck: false,
                },
                include: ['src'],
            },
            null,
            2
        )
    );

    writeFileSync(
        join(appDir, 'vite.config.ts'),
        `import { defineConfig } from 'vite';\nimport sigx from '@sigx/vite';\nexport default defineConfig({ plugins: [sigx()] });\n`
    );

    writeFileSync(
        join(appDir, 'index.html'),
        `<!doctype html><html><body><div id="app"></div><script type="module" src="/src/main.tsx"></script></body></html>\n`
    );

    mkdirSync(join(appDir, 'src'), { recursive: true });
    writeFileSync(
        join(appDir, 'src', 'main.tsx'),
        [
            "import { component, signal, defineApp } from 'sigx';",
            // The two client-installed packs ride the same app: their browser
            // entries must resolve from the tarballs and bundle cleanly.
            "import { cachePlugin } from '@sigx/cache';",
            "import { serverPlugin } from '@sigx/server/plugin';",
            '',
            'const Counter = component(() => {',
            '  const count = signal(0);',
            '  const form = signal({ name: \'\' });',
            '  return () => (',
            '    <div>',
            '      <button onClick={() => count.value++}>count: {count.value}</button>',
            '      <input model={[form, \'name\']} />',
            '      <p use:show={count.value > 0}>visible after first click</p>',
            '    </div>',
            '  );',
            '});',
            '',
            'defineApp(<Counter />)',
            '  .use(cachePlugin({ staleTime: 30_000 }))',
            '  .use(serverPlugin())',
            "  .mount(document.getElementById('app')!);",
            '',
        ].join('\n')
    );

    // Every runtime export subpath of every tarball, imported for real under
    // Node from the installed packages — vite never type-checks, so a
    // type-only reference would prove nothing. The list is derived from the
    // packed manifests' `exports` maps, so a new subpath is covered the day
    // it is added. The guard is "the module loads": resolution through the
    // export map plus top-level evaluation, under both the default and the
    // production conditions (`@sigx/runtime-dom/platform` legitimately
    // exports nothing, so a named-export check would be wrong there).
    const entries = runtimeEntries(packed);
    writeFileSync(
        join(appDir, 'smoke-entries.mjs'),
        [
            `const ENTRIES = ${JSON.stringify(entries, null, 2)};`,
            'for (const spec of ENTRIES) {',
            '  try {',
            '    await import(spec);',
            '  } catch (err) {',
            '    throw new Error(`${spec}: failed to load from the published shape — ${err.message}`);',
            '  }',
            '}',
            'console.log(`   ✔ ${ENTRIES.length} export subpaths load`);',
            '',
        ].join('\n')
    );
    console.log(`   ${entries.length} runtime export subpaths across ${packed.length} packages`);

    step('Install scratch app (npm — to avoid pnpm workspace hoisting interference)');
    run('npm install --no-audit --no-fund --loglevel=error', { cwd: appDir });

    step('Build scratch app');
    run('npm run build', { cwd: appDir });

    // vite never typechecks. This is the one place the PUBLISHED types face a
    // consumer: the JSX base namespace must reach a jsxImportSource of
    // @sigx/runtime-core, and every .d.ts in the tarballs must resolve.
    step('Typecheck scratch app against the tarballs\' emitted types (skipLibCheck: false)');
    run('npx tsc --noEmit -p tsconfig.json', { cwd: appDir });

    step('Build a component library and check children against its emitted declarations (#776)');
    checkLibraryDeclarations();

    step('Import every runtime export subpath under Node (default + production conditions)');
    run('node smoke-entries.mjs', { cwd: appDir });
    run('node --conditions production smoke-entries.mjs', { cwd: appDir });

    step('Assert production build resolved the production dist (devtools/dev-warnings stripped)');
    const assetsDir = join(appDir, 'dist', 'assets');
    const bundles = readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
    if (bundles.length === 0) {
        throw new Error('Scratch app build produced no JS assets to inspect.');
    }
    const FORBIDDEN = ['__SIGX_DEVTOOLS_HOOK__', 'process.env.NODE_ENV', 'called outside of component setup'];
    // Platform side effects must SURVIVE tree-shaking: the scratch app uses
    // model={...} and use:show, both served by @sigx/runtime-dom's platform
    // side-effect chunk (model processor + built-in directive registration
    // live in the SAME chunk by construction). The show directive's Symbol
    // description is the marker because it is unique to that chunk —
    // protocol strings like 'checkbox'/'radio'/'onUpdate:modelValue' also
    // appear in patchProp and would mask a dropped chunk.
    const REQUIRED = [
        {
            marker: 'sigx.show.originalDisplay',
            what: 'the @sigx/runtime-dom platform side-effect chunk (model processor + built-in directives)'
        },
        // The duplicate-copy stamps (rfc-1.0 §3.4) are top-level calls in the
        // modules that own each singleton's state, under `sideEffects: false`.
        // This is the only place a CONSUMER's production tree-shake is proven
        // to keep them — unit tests import sources and never bundle. The seam
        // name occurs ONLY at those call sites (`assertSingleCopy` takes it as
        // a parameter and never spells it), so the marker cannot be satisfied
        // by the guard function alone surviving via `/internals`.
        {
            marker: '__SIGX_REACTIVITY__',
            what: 'the @sigx/reactivity duplicate-copy stamp (the top-level assertSingleCopy call in effect.ts)'
        },
        {
            marker: '__SIGX_RUNTIME_CORE__',
            what: 'the @sigx/runtime-core duplicate-copy stamp (the top-level assertSingleCopy call in component-lifecycle.ts)'
        }
    ];
    const allContent = bundles.map((f) => readFileSync(join(assetsDir, f), 'utf-8'));
    for (let i = 0; i < bundles.length; i++) {
        for (const marker of FORBIDDEN) {
            if (allContent[i].includes(marker)) {
                throw new Error(
                    `Production bundle ${bundles[i]} contains "${marker}" — the production export condition ` +
                    'did not resolve to the .prod.js dist, or the prod dist is not fully stripped.'
                );
            }
        }
    }
    for (const { marker, what } of REQUIRED) {
        if (!allContent.some((c) => c.includes(marker))) {
            throw new Error(
                `No production bundle contains "${marker}" — ${what} was tree-shaken away; ` +
                'the sideEffects-listed platform entry/chunk chain is broken.'
            );
        }
    }
    console.log(`   ✔ ${bundles.length} bundle(s) clean and platform side effects retained`);

    step('Build a resumable page and check what it loads at start (#838)');
    checkResumeEntry();

    // -----------------------------------------------------------------------
    // Scratch app #2 (rfc-deploy §3.1/§6): the BUNDLED edge build from real
    // tarballs — cloudflare() from the packed @sigx/cloudflare, the platform
    // entry scaffolded by the adapter itself, wrangler.jsonc generated, and
    // the bundled server output provably prod + node:-free.
    // -----------------------------------------------------------------------
    step('Create cloudflare scratch app (bundled edge build)');
    const cfDir = join(sandbox, 'app-cf');
    mkdirSync(join(cfDir, 'src'), { recursive: true });
    writeFileSync(join(cfDir, 'package.json'), JSON.stringify({
        name: 'sigx-pack-smoke-cf',
        version: '0.0.0',
        private: true,
        type: 'module',
        scripts: { build: 'vite build --app' },
        dependencies: deps,
        devDependencies: appPkg.devDependencies,
    }, null, 2));
    writeFileSync(join(cfDir, 'tsconfig.json'), readFileSync(join(appDir, 'tsconfig.json')));
    writeFileSync(
        join(cfDir, 'vite.config.ts'),
        [
            "import { defineConfig } from 'vite';",
            "import sigx from '@sigx/vite';",
            "import { cloudflare } from '@sigx/cloudflare';",
            'export default defineConfig({',
            "  plugins: [sigx({ ssr: { entry: 'src/entry-server.tsx', adapter: cloudflare() } })]",
            '});',
            '',
        ].join('\n')
    );
    writeFileSync(
        join(cfDir, 'index.html'),
        `<!doctype html><html><head></head><body><div id="app"><!--ssr-outlet--></div><script type="module" src="/src/entry-client.tsx"></script></body></html>\n`
    );
    writeFileSync(join(cfDir, 'src', 'entry-client.tsx'), `console.log('client');\n`);
    writeFileSync(
        join(cfDir, 'src', 'entry-server.tsx'),
        [
            "import { component } from 'sigx';",
            'const Page = component(() => {',
            "  return () => <main>pack-smoke-cf</main>;",
            '});',
            'export function createApp(_url: string) {',
            '  return <Page />;',
            '}',
            '',
        ].join('\n')
    );
    // Deliberately NO src/entry.cloudflare.ts — the adapter's setup() hook
    // must scaffold it from the real tarball.

    step('Install cloudflare scratch app');
    run('npm install --no-audit --no-fund --loglevel=error', { cwd: cfDir });

    step('Build cloudflare scratch app (vite build --app)');
    run('npm run build', { cwd: cfDir });

    step('Assert the adapter scaffolded + generated, and the bundle is provably prod');
    if (!existsSync(join(cfDir, 'src', 'entry.cloudflare.ts'))) {
        throw new Error('cloudflare(): setup() did not scaffold src/entry.cloudflare.ts from the tarball.');
    }
    if (!existsSync(join(cfDir, 'wrangler.jsonc'))) {
        throw new Error('cloudflare(): generate() did not write wrangler.jsonc.');
    }
    const wrangler = readJson(join(cfDir, 'wrangler.jsonc'));
    if (wrangler.main !== 'dist/server/entry.cloudflare.js') {
        throw new Error(`wrangler.jsonc main is ${wrangler.main} — expected dist/server/entry.cloudflare.js`);
    }
    const serverDir = join(cfDir, 'dist', 'server');
    const serverBundles = readdirSync(serverDir).filter((f) => f.endsWith('.js'));
    if (!serverBundles.includes('entry.cloudflare.js')) {
        throw new Error(`Bundled build did not produce entry.cloudflare.js (got: ${serverBundles.join(', ')})`);
    }
    for (const f of serverBundles) {
        const content = readFileSync(join(serverDir, f), 'utf-8');
        // Fresh regex per file — a shared /g regex carries lastIndex across
        // iterations and silently skips matches.
        const importRe = /(?:from\s*|import\s*\(?\s*)["']([^"']+)["']/g;
        for (const marker of FORBIDDEN) {
            if (content.includes(marker)) {
                throw new Error(
                    `Bundled server output ${f} contains "${marker}" — the production condition did not ` +
                    'resolve to the .prod.js dist inside the edge bundle.'
                );
            }
        }
        for (let m = importRe.exec(content); m; m = importRe.exec(content)) {
            const spec = m[1];
            if (spec.startsWith('.') || spec.startsWith('/')) continue;
            if (/^cloudflare:/.test(spec)) continue;
            throw new Error(
                `Bundled server output ${f} still imports "${spec}" — the edge bundle must be ` +
                'self-contained (node: and bare imports forbidden beyond runtimeExternal).'
            );
        }
    }
    console.log(`   ✔ scaffolded entry + wrangler.jsonc + ${serverBundles.length} self-contained prod server bundle(s)`);

    step('✅ Pack smoke test passed');
}

try {
    main();
} catch (err) {
    console.error('\n❌ Pack smoke test failed:', err.message);
    console.error(`   Sandbox preserved for inspection: ${sandbox}`);
    process.exitCode = 1;
    process.exit(1);
}

// Best-effort cleanup on success only — leave the sandbox on failure for debugging.
try {
    rmSync(sandbox, { recursive: true, force: true });
} catch {
    // ignore
}
