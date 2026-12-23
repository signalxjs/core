/**
 * Islands SSR Plugin
 *
 * Implements the SSRPlugin interface to add islands architecture support:
 * - Selective hydration via client:* directives
 * - Signal state tracking and serialization for island components
 * - Client-side deferred hydration strategies (load, idle, visible, media, only)
 *
 * Async streaming is handled by the core server-renderer. This plugin augments
 * the streamed replacements with island-specific data (signal state, hydration info)
 * via the `onAsyncComponentResolved` hook.
 *
 * @example
 * ```ts
 * import { defineApp } from 'sigx';
 * import { createSSR } from '@sigx/server-renderer';
 * import { islandsPlugin } from '@sigx/ssr-islands';
 *
 * const app = defineApp(<App />).use(islandsPlugin({ manifest }));
 * const html = await createSSR().render(app);
 * ```
 */

import type { SSRPack } from '@sigx/server-renderer';
import { registerClientPlugin, provideHydrateDefaults, provideSSRPlugin } from '@sigx/server-renderer/client';
import type { App } from 'sigx';
import { islandsServerHooks, PLUGIN_NAME, type IslandsPluginOptions } from './server/plugin-server';

export type { IslandsPluginOptions, IslandsManifestV2, IslandManifestEntry } from './server/plugin-server';

// One copy of the client hook logic: the app-rooted form registers the same
// hooks eagerly that hydrateIslands() registers lazily.
import { islandsClientHooks } from './client/plugin-hooks';

// ─── Plugin Implementation ──────────────────────────────────────

/**
 * Create an islands plugin — one install shape (#413): `app.use(islandsPlugin())`.
 *
 * - On the server (the entry-server's per-request app factory): `install(app)`
 *   registers the SSRPlugin half via `provideSSRPlugin`, so the render maps
 *   `client:*` directives onto boundary records via `resolveBoundary`, tracks
 *   signal state, and writes it into the core __SIGX_BOUNDARIES__ table.
 * - On the client (app-rooted form): declares islands mode by providing
 *   `{ boundaries: 'explicit' }` hydration defaults (only boundary-table
 *   entries hydrate — no root walk) and registers the signal-state restore
 *   hook. `app.hydrate('#app')` then does the rest.
 *
 * The standalone `hydrateIslands()` entry remains for app-less pages; pair
 * it with `registerClientPlugin(islandsPlugin())` for state restoration.
 */
export function islandsPlugin(options?: IslandsPluginOptions): SSRPack {
    const pack: SSRPack = {
        name: PLUGIN_NAME,

        install(app: App) {
            // Islands mode is an app declaration, carried by the plugin —
            // never implied by a package import (rfc-ssr-platform open
            // question 5, resolved as plugin-provided via the DI seam).
            provideHydrateDefaults(app._context, { boundaries: 'explicit' });
            // Hand the server render hooks to the SSR pipeline (#413). The
            // closed-over `pack` is the one object both faces share — plugin
            // identity stays stable for dedupe, and no `this` cast is needed.
            provideSSRPlugin(app._context, pack);
            // Client-only: a per-request SERVER app must not touch the
            // module-level client registry (its first-wins dedup would fire
            // on every request, and the hooks are never consumed there).
            if (typeof document !== 'undefined') {
                registerClientPlugin(pack);
            }
        },

        server: islandsServerHooks(options),

        // The hooks live in ./client/plugin-hooks so the standalone
        // hydrateIslands() entry can register them LAZILY (they ride the
        // hydration-core chunk); this app/SSR-rooted plugin object registers
        // the same hooks eagerly — full runtime by definition.
        client: islandsClientHooks.client
    };
    return pack;
}
