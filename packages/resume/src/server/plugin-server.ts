/**
 * The resume pack's server half: its SSRPlugin hooks, with no import of the
 * client half (`@sigx/server-renderer/client`). The isomorphic pack
 * (`../plugin`) adds its install to these; Velt builds (`../velt`), which
 * render on the server only, use these alone.
 */

import type { SSRPlugin, ResolvedBoundary, SSRContext } from '@sigx/server-renderer/server';
import { serializeBoundaryProps, getTypeHandlers } from '@sigx/server-renderer/server';
import type { VNode, ComponentSetupContext } from 'sigx';
import { signal } from 'sigx';
import type { ResumePluginOptions } from '../types';
import { createTrackingSignal, serializeSignalState } from './track-signal';
// The setup-context augmentation (`$sigxB`, which transformComponentContext stamps).
import '../setup-context';

interface ResumePluginData {
    /** Per-component signal maps, keyed by component ID. */
    signalMaps: Map<number, Map<string, any>>;
    /**
     * Boundary ids resume actually claimed in resolveBoundary. Later hooks
     * guard on THIS, not on `ctx.getBoundary(id)` — a record's existence
     * only proves that SOME plugin won the consult.
     */
    claimed: Set<number>;
    /**
     * Claimed ids whose usage-site props the snapshot could not fully carry
     * (children/slots/render props/…) — a server re-render from the record
     * would produce different HTML. Stamped `refreshable: false` onto the
     * record in afterRenderComponent (rfc-server §6.3 decline).
     */
    lossy: Set<number>;
    /**
     * Handler-chunk URLs of the boundaries this request claimed, resolved
     * through the manifest's `handlers` table — what the `assets()` hook
     * emits as modulepreload links (#410). Empty without a manifest (dev).
     */
    preload: Set<string>;
}

export const PLUGIN_NAME = 'resume';

/**
 * The transform's component stamp (private transform↔runtime contract).
 * `__resumeMode` also exists on stamped factories but is a TRANSFORM-side
 * concept: it decides which attributes a component's elements carry (QRLs
 * vs `data-sigx-wake:*`). The plugin records `hydrate: 'never'` either way —
 * the pack's delegation owns all waking — so it never reads the mode.
 */
interface ResumeStamps {
    __resumeId?: string;
    /**
     * The component's extracted handler symbols (absent in hydrate mode —
     * all-or-nothing). Keys into `manifest.handlers`; every symbol of one
     * module shares one handlers chunk, so this usually resolves to a
     * single URL per component.
     */
    __resumeQrls?: string[];
}

/** The resume pack's server hooks (`SSRPlugin.server`), for `options`' manifest. */
export function resumeServerHooks(options?: ResumePluginOptions): NonNullable<SSRPlugin['server']> {
    return {
        // The component hooks act on resumable components only: types
        // stamped with __resumeId (Velt builds' SSR writers read this).
        claims: {
            component: (type: any) => !!(type as ResumeStamps).__resumeId
        },

        setup(ctx: SSRContext) {
            ctx.setPluginData<ResumePluginData>(PLUGIN_NAME, {
                signalMaps: new Map(),
                claimed: new Set(),
                lossy: new Set(),
                preload: new Set()
            });
        },

        resolveBoundary(vnode: VNode, ctx: SSRContext): ResolvedBoundary | undefined {
            const stamps = vnode.type as ResumeStamps;
            const resumeId = stamps.__resumeId;
            if (!resumeId) return undefined; // Not a resumable component — don't claim it

            const allProps = vnode.props || {};
            // A client:* directive at the usage site means islands owns
            // this boundary regardless of .use() order — decline.
            if (Object.keys(allProps).some((key) => key.startsWith('client:'))) {
                if (__DEV__) {
                    console.warn(
                        `[sigx resume] <${resumeId}> is a resume component used with a client:* ` +
                        `directive — the islands plugin owns it here; resume steps aside. Drop the ` +
                        `directive to make it resumable at this usage site.`
                    );
                }
                return undefined;
            }

            let chunk: { url: string; export?: string } | undefined;
            const entry = options?.manifest?.components[resumeId];
            if (entry) {
                chunk = { url: entry.chunkUrl, export: entry.exportName };
            }

            // Strip framework-internal props; serialize the rest — they
            // become $scope.props on the client and the upgrade's mount
            // snapshot. The key is passed even when undefined so core
            // never falls back to its own snapshot.
            const { children: _children, slots: _slots, $models: _models, ...propsData } = allProps;
            const props = serializeBoundaryProps(propsData, getTypeHandlers(ctx));

            // Remember the claim — the component's id is current when
            // resolveBoundary runs.
            const id = ctx.currentComponentId();
            if (id === undefined) return undefined;
            const data = ctx.getPluginData<ResumePluginData>(PLUGIN_NAME);
            data?.claimed.add(id);

            // The handler chunk this boundary's first interaction will
            // import — warm it from the shell (#410). The manifest is
            // the only source of chunk URLs; dev runs manifest-less and
            // the registry resolves symbols lazily there.
            const handlers = options?.manifest?.handlers;
            if (data && handlers && stamps.__resumeQrls) {
                for (const symbol of stamps.__resumeQrls) {
                    const ref = handlers[symbol];
                    if (ref) data.preload.add(ref.chunkUrl);
                }
            }

            // Would a server re-render from this snapshot reproduce the
            // HTML? children/slots/$models never serialize, and any
            // other dropped prop (render props, symbols, circulars)
            // shaped this render but cannot reach a refresh render.
            // Dropped on* handlers are fine — they never shape server
            // HTML — and so are undefined values (absent on re-render).
            let lossy =
                _children !== undefined || _slots !== undefined || _models !== undefined;
            if (!lossy) {
                for (const key in propsData) {
                    const value = propsData[key];
                    if (value === undefined || key === 'key' || key === 'ref') continue;
                    // Any `on*` FUNCTION is a handler, whatever its
                    // casing. The old test required an upper-case third
                    // character, which is the camelCase convention rather
                    // than a rule — `onclick` is equally valid, the DOM
                    // attribute types advertise exactly that spelling, and
                    // a props spread makes lowercase handlers easy to
                    // forward. Those boundaries were being marked lossy
                    // for carrying a handler, which is the one thing this
                    // check is supposed to forgive. The `typeof` is what
                    // keeps a genuine data prop like `once: true` honest.
                    if (key.startsWith('on') && key.length > 2 && typeof value === 'function') {
                        continue;
                    }
                    if (!props || !(key in props)) {
                        lossy = true;
                        break;
                    }
                }
            }
            if (lossy) data?.lossy.add(id);

            // ALL resume boundaries opt out of core scheduling — the
            // pack's delegation wakes them (QRL replay for 'resume'
            // components, full hydration for 'hydrate' ones via their
            // wake attributes). flush is never set — content SSRs per
            // core defaults, streaming included. `component` names the
            // record (#259) — core's __islandId || __name derivation
            // doesn't apply to resume stamps.
            return { hydrate: 'never', chunk, component: resumeId, props };
        },

        assets(ctx: SSRContext): { modulepreload?: string[] } | void {
            // `ResumeManifest.handlers` does what it says (#410): the
            // handler chunks of the resume boundaries THIS request
            // recorded get `<link rel="modulepreload">` from the shell —
            // the bytes download off the critical path, execution still
            // waits for the first interaction (the loader stays the
            // page's only script). A page without a resume boundary
            // emits nothing; the component (upgrade) chunk is never
            // warmed — upgrade-on-write is deliberately lazy, and core
            // already skips `hydrate: 'never'` records' chunks.
            const data = ctx.getPluginData<ResumePluginData>(PLUGIN_NAME);
            if (!data || data.preload.size === 0) return;
            return { modulepreload: [...data.preload] };
        },

        transformComponentContext(
            ctx: SSRContext,
            vnode: VNode,
            componentCtx: ComponentSetupContext
        ): ComponentSetupContext | void {
            if (!(vnode.type as ResumeStamps).__resumeId) return; // Not resumable — don't touch

            // Transform hooks run for EVERY plugin — only boundaries
            // resume itself claimed in resolveBoundary are touched
            // (declined client:* sites and other packs' wins are not).
            const id = ctx.currentComponentId();
            if (id === undefined) return;
            const data = ctx.getPluginData<ResumePluginData>(PLUGIN_NAME);
            if (!data?.claimed.has(id)) return;
            if (!ctx.getBoundary(id)) return;

            const signalMap = new Map<string, any>();
            data.signalMaps.set(id, signalMap);

            // Capture named-signal state for the resumed scope.
            componentCtx.signal = createTrackingSignal(signalMap) as typeof signal;
            // The transform-injected `data-sigx-b={ctx.$sigxB}` prop reads
            // this — every QRL-carrying element self-describes its
            // boundary. Props evaluate inside the owning component's
            // render, so ownership is lexical. (Typed by the
            // setup-context augmentation, #416.)
            componentCtx.$sigxB = String(id);

            return componentCtx;
        },

        afterRenderComponent(
            id: number,
            _vnode: VNode,
            _html: string,
            ctx: SSRContext
        ): string | void {
            // Capture signal state into the core boundary record — the
            // table ships it to the client, where it becomes the resumed
            // scope (and the upgrade's restore seed). Guard on resume's
            // own claim — this hook fires for every recorded boundary.
            const data = ctx.getPluginData<ResumePluginData>(PLUGIN_NAME);
            if (!data?.claimed.has(id)) return;
            const record = ctx.getBoundary(id);
            if (!record) return;

            // The lossy-snapshot verdict from resolveBoundary lands on
            // the record here (the record doesn't exist yet up there).
            if (data.lossy.has(id)) record.refreshable = false;

            const signalMap = data.signalMaps.get(id);
            if (signalMap && signalMap.size > 0) {
                const state = serializeSignalState(signalMap, getTypeHandlers(ctx));
                if (state) {
                    record.state = state;
                }
            }
        },

        onAsyncComponentResolved(
            id: number,
            _html: string,
            ctx: SSRContext
        ): { html?: string; preScript?: string } | void {
            // Re-capture after async data resolved — core re-emits the
            // mutated record as the __SIGX_BOUNDARIES__ preScript patch,
            // so delegation over streamed content resumes current state.
            // Same claim guard: streamed boundaries of other packs pass
            // through here too.
            const data = ctx.getPluginData<ResumePluginData>(PLUGIN_NAME);
            if (!data?.claimed.has(id)) return;
            const record = ctx.getBoundary(id);
            if (!record) return;

            const signalMap = data.signalMaps.get(id);
            if (signalMap && signalMap.size > 0) {
                const state = serializeSignalState(signalMap, getTypeHandlers(ctx));
                if (state) {
                    record.state = state;
                } else if (record.state) {
                    // The async phase made every key unserializable —
                    // stale pre-async state must not ship (the resumed
                    // scope would show values the DOM no longer matches).
                    delete record.state;
                }
            }
        }
    };
}
