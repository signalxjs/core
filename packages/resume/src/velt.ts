/**
 * @sigx/resume for Velt builds (the `"velt"` export condition): the pack's
 * server half only. A Velt program renders on the server, and the client
 * half (the loader, the upgrade) is browser code.
 */

import type { SSRPlugin } from '@sigx/server-renderer/server';
import type { ResumePluginOptions } from './types';
import { resumeServerHooks, PLUGIN_NAME } from './server/plugin-server';

// Load the setup-context augmentation ($sigxB — the transform↔runtime contract)
import './setup-context';

export type { ResumePluginOptions, ResumeManifest, ResumeChunkRef } from './types';

/** The resume pack's server half, for `createSSR({ plugins: [resumePlugin()] })`. */
export function resumePlugin(options?: ResumePluginOptions): SSRPlugin {
    return { name: PLUGIN_NAME, server: resumeServerHooks(options) };
}
