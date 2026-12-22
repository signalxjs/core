/**
 * SSR writers: Velt builds of the server renderer only.
 *
 * Velt resolves `@sigx/server-renderer/server` through its `"velt"` export
 * condition to `./velt.ts`, which re-exports this module. Node builds never
 * load it. Without a writer attached, `renderNode` keeps its usual path
 * (`componentWriterHook` stays null).
 *
 * A writer is a function attached to a component (`ssrWriter`). It writes
 * the component's HTML into the walk's buffer from the component's props:
 * static markup, escaped dynamic parts, and its child components through
 * their own writers (`writeChild`) or through sigx's walk (`renderFallback`).
 * It stands in for the component's setup and render, so it may only be
 * attached to a component whose setup reads nothing but its props and slots
 * (no instance hooks, no `inject`, no `useData`), and it must write what
 * sigx's walk would write, byte for byte. A writer may decline (return false)
 * before writing anything. The component then renders through sigx's walk
 * with the id it already has.
 *
 * Plugins that hook into components (`resolveBoundary`,
 * `transformComponentContext`, `afterRenderComponent`):
 * - A plugin that declares `claims` and claims the component: the component
 *   renders through sigx's walk, so every hook runs as usual. A declaring
 *   plugin that doesn't claim the component is not called for it.
 * - A plugin with component hooks and no `claims`: it sees every component.
 *   Around a writer, its `resolveBoundary` runs after the id is allocated,
 *   its `transformComponentContext` on the setup context the walk would
 *   build, and its `afterRenderComponent` before the trailing marker, in the
 *   walk's order. If a boundary is resolved, or a transform replaced the
 *   context's props or slots, the walk renders the component and reuses what
 *   was consulted and built.
 */

import type { ComponentFactory, ComponentSetupContext, AppContext, JSXElement, VNode } from 'sigx';
import { jsx } from 'sigx';
import type { SSRContext } from './context';
import type { SSRPlugin } from '../plugin';
import {
    createComponentState,
    renderNodeSync,
    setComponentWriterHook,
    type ComponentRenderState,
    type RenderBufState,
    type WriterHandback
} from './render-core';

/** Where a writer writes: the walk's buffer and state, and what a fallback needs. */
export class SsrWriter {
    constructor(
        public ctx: SSRContext,
        public parentCtx: ComponentSetupContext | null,
        public appContext: AppContext | null,
        public buf: string[],
        public state: RenderBufState
    ) {}

    /** Append markup (not text: a following text run gets no `<!--t-->` separator). */
    write(s: string): void {
        this.buf.push(s);
        this.state.len += s.length;
        this.state.lastWasText = false;
    }
}

/**
 * A component's SSR writer: writes the component's HTML, or returns false before
 * writing. `w` is an `SsrWriter`. It is the type of `ComponentFactory.__ssr`
 * itself, not a copy of it: Velt infers what a function type written without
 * `throws` throws for each place it is written, and a writer that can throw then
 * couldn't be stored in a field typed by another one (velt-lang/velt#5444).
 */
export type ComponentWriter = NonNullable<ComponentFactory<any, any, any>['__ssr']>;

/** Attach `writer` to `component` (and install the walk's writer hook, once). */
export function ssrWriter(component: any, writer: ComponentWriter): void {
    setComponentWriterHook(writeComponent);
    component.__ssr = writer;
}

/** Detach `component`'s writer: it renders through sigx's walk again. */
export function removeSsrWriter(component: any): void {
    component.__ssr = undefined;
}

/**
 * Render `element` through sigx's walk into the writer's buffer: a child the
 * writer can't write itself. Synchronous: throws if the subtree suspends.
 */
export function renderFallback(element: JSXElement, w: SsrWriter): void {
    renderNodeSync(element, w.ctx, w.parentCtx, w.appContext, w.buf, w.state);
}

/**
 * Write a child component directly through `write`, with its id taken in
 * sigx's pre-order and its trailing marker. `write` must not decline. When a
 * plugin of the request hooks into components, the child goes through sigx's
 * walk as `jsx(type, props, key)` instead, so the plugins see it (it is still
 * written by its attached writer when nothing claims it).
 */
export function writeChild<P>(
    w: SsrWriter,
    type: any,
    props: P,
    write: (props: P, w: SsrWriter) => void,
    key?: string
): void {
    if (planFor(w.ctx).hooked) {
        renderFallback(jsx(type, props as any, key), w);
        return;
    }
    const id = w.ctx.nextId();
    w.ctx.pushComponent(id);
    write(props, w);
    w.write('<!--$c:' + id + '-->');
    w.ctx.popComponent();
}

/** What a request's plugins ask of components with writers. */
class WriterPlan {
    /** Some plugin has a component hook. */
    hooked = false;
    /** The plugins with component hooks and `claims`. */
    declared: SSRPlugin[] = [];
    /** The plugins with component hooks and no `claims`: called around writers. */
    undeclared: SSRPlugin[] = [];
    /** Some undeclared plugin has `transformComponentContext`. */
    transforms = false;
}

const NO_HOOKS = new WriterPlan();
let planCtx: SSRContext | null = null;
let plan: WriterPlan = NO_HOOKS;

/** The plan of `ctx`'s request (cached for the last request asked about). */
function planFor(ctx: SSRContext): WriterPlan {
    if (planCtx === ctx) return plan;
    const p = new WriterPlan();
    for (const plugin of ctx._plugins ?? []) {
        const s = plugin.server;
        if (!s || !(s.resolveBoundary || s.transformComponentContext || s.afterRenderComponent)) continue;
        p.hooked = true;
        if (s.claims) {
            p.declared.push(plugin);
        } else {
            p.undeclared.push(plugin);
            if (s.transformComponentContext) p.transforms = true;
        }
    }
    planCtx = ctx;
    plan = p.hooked ? p : NO_HOOKS;
    return plan;
}

/** Does a declaring plugin claim this component? */
function claimed(declared: SSRPlugin[], vnode: VNode): boolean {
    for (const plugin of declared) {
        const c = plugin.server!.claims!;
        if (c.component && c.component(vnode.type)) return true;
        if (c.callSite && c.callSite((vnode.props || {}) as Record<string, any>)) return true;
    }
    return false;
}

/** The walk's writer hook (`ComponentWriterHook`; module docs). */
function writeComponent(
    vnode: VNode,
    id: number,
    ctx: SSRContext,
    parentCtx: ComponentSetupContext | null,
    appContext: AppContext | null,
    buf: string[],
    state: RenderBufState
): boolean | WriterHandback {
    const writer = (vnode.type as any).__ssr as ComponentWriter;
    const props = (vnode.props || {}) as Record<string, any>;
    const p = planFor(ctx);
    const w = new SsrWriter(ctx, parentCtx, appContext, buf, state);
    if (!p.hooked) {
        if (!writer(props, w)) return false;
        w.write('<!--$c:' + id + '-->');
        return true;
    }
    if (p.declared.length > 0 && claimed(p.declared, vnode)) return false;
    if (p.undeclared.length === 0) {
        if (!writer(props, w)) return false;
        w.write('<!--$c:' + id + '-->');
        return true;
    }

    // Plugins without `claims`: their hooks run around the writer, at the walk's points.
    for (const plugin of p.undeclared) {
        const resolved = plugin.server!.resolveBoundary?.(vnode, ctx);
        if (resolved) return { boundary: resolved, state: undefined };
    }
    let built: ComponentRenderState | undefined;
    if (p.transforms) {
        built = createComponentState(vnode, ctx, parentCtx, appContext, id, p.undeclared);
        if (!built.ownPropsKept) return { boundary: undefined, state: built };
    }
    if (!writer(props, w)) return { boundary: undefined, state: built };
    for (const plugin of p.undeclared) {
        const appended = plugin.server!.afterRenderComponent?.(id, vnode, '', ctx);
        if (appended) w.write(appended);
    }
    w.write('<!--$c:' + id + '-->');
    return true;
}
