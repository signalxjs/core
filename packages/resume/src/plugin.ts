/**
 * Resume SSR Plugin (#241)
 *
 * The second first-party strategy pack on @sigx/server-renderer's public
 * plugin API — resumability:
 *
 * - Components stamped by the `sigxResume()` Vite transform (`__resumeId`)
 *   become boundaries with `hydrate: 'never'` — core schedules nothing for
 *   them; the pack's delegation loader wakes them from serialized state.
 * - Components the transform could not fully extract
 *   (`__resumeMode: 'hydrate'`) also record `hydrate: 'never'` but carry
 *   `data-sigx-wake:*` attributes instead of QRLs — the pack's delegation
 *   fully hydrates them on first interaction. Core never schedules resume
 *   boundaries: a resumable page ships no upfront runtime that could
 *   install core's interaction listeners.
 * - Named-signal state is captured during server setup (tracking signal) and
 *   shipped in the component's `__SIGX_BOUNDARIES__` record, where the
 *   client rebuilds the handler scope (`$scope.signals.<name>`) without
 *   running setup.
 * - `$sigxB` — the per-request boundary id — is exposed on the setup context
 *   so the transform-injected `data-sigx-b={ctx.$sigxB}` prop renders each
 *   interactive element's boundary resolution inline (lexical ownership; no
 *   DOM-ancestry search).
 *
 * The client half lives in `@sigx/resume/loader` (the delegation loader —
 * the page's only script) and `@sigx/resume/client` (scope resume,
 * upgrade-on-write); this module is WinterCG-clean server territory.
 *
 * @example
 * ```ts
 * import { defineApp } from 'sigx';
 * import { createSSR } from '@sigx/server-renderer';
 * import { resumePlugin } from '@sigx/resume';
 *
 * const app = defineApp(<App />).use(resumePlugin({ manifest }));
 * const html = await createSSR().render(app);
 * ```
 */

import type { SSRPack } from '@sigx/server-renderer';
import { provideHydrateDefaults, provideSSRPlugin } from '@sigx/server-renderer/client';
import type { App } from 'sigx';
import type { ResumePluginOptions } from './types';
import { resumeServerHooks, PLUGIN_NAME } from './server/plugin-server';

/**
 * Create a resume plugin — one install shape (#413): `app.use(resumePlugin())`.
 *
 * - On the server (the entry-server's per-request app factory): `install(app)`
 *   registers the SSRPlugin half via `provideSSRPlugin`, so the render claims
 *   components carrying the transform's `__resumeId` stamp — unless the
 *   usage site also carries a `client:*` islands directive, which islands
 *   owns (`app.use(islandsPlugin()).use(resumePlugin())` when combining).
 * - On the client, installing on an app **coexists** with normal hydration:
 *   `hydrate()` still walks the root, and resume boundaries are skipped on
 *   the way past for the loader to wake on interaction. Pass
 *   `{ boundaries: 'explicit' }` to opt out of the root walk (the app-less /
 *   islands posture). The upgrade restore hook is NOT registered here —
 *   `client/upgrade.ts` registers it lazily on first upgrade, so app-less
 *   resumable pages (whose whole bootstrap is the generated loader entry)
 *   get it for free and this module stays free of client-runtime imports.
 */
export function resumePlugin(options?: ResumePluginOptions): SSRPack {
    const pack: SSRPack = {
        name: PLUGIN_NAME,

        install(app: App) {
            // Only when asked for. Declaring 'explicit' here used to be
            // unconditional, which took `hydrate()` down the no-root-walk
            // path: it schedules table boundaries and returns, and every
            // resume record is `hydrate: 'never'`, so an app that installed
            // this plugin hydrated NOTHING — a dead shell, no warning (#483).
            if (options?.boundaries) {
                provideHydrateDefaults(app._context, { boundaries: options.boundaries });
            }
            // Hand the server render hooks to the SSR pipeline (#413). The
            // closed-over `pack` is the one object both faces share — plugin
            // identity stays stable for dedupe, and no `this` cast is needed.
            provideSSRPlugin(app._context, pack);
        },

        server: resumeServerHooks(options)
    };
    return pack;
}
