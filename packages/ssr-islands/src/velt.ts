/**
 * @sigx/ssr-islands for Velt builds (the `"velt"` export condition): the
 * pack's server half only. A Velt program renders on the server, and the
 * client half (the hydration runtime) is browser code.
 */

import type { SSRPlugin } from '@sigx/server-renderer/server';
import { islandsServerHooks, PLUGIN_NAME, type IslandsPluginOptions } from './server/plugin-server';

export type { IslandsPluginOptions, IslandsManifestV2, IslandManifestEntry } from './server/plugin-server';
export { createTrackingSignal, serializeSignalState } from './server/render-component';
export type { SSRSignalFn } from './server/render-component';
export type { ClientDirectives } from './client-directives';

// Side-effect import: registers module augmentation for client:* directives
// on ComponentAttributeExtensions so TypeScript accepts them on components.
import './client-directives';

/** The islands pack's server half, for `createSSR({ plugins: [islandsPlugin()] })`. */
export function islandsPlugin(options?: IslandsPluginOptions): SSRPlugin {
    return { name: PLUGIN_NAME, server: islandsServerHooks(options) };
}
