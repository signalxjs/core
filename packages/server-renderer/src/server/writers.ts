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
 * A writer that throws fails like a component whose render throws: what it
 * wrote is taken back, the error goes to the enclosing `errorScope` or is
 * replaced by the error HTML, and its siblings render. The ids its children
 * took are not given out again.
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
    writerErrorFallback,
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
 * writer can't write itself. Synchronous: throws if the subtree suspends, which
 * fails the writer's component.
 */
export function renderFallback(element: JSXElement, w: SsrWriter): void {
    renderNodeSync(element, w.ctx, w.parentCtx, w.appContext, w.buf, w.state);
}

/**
 * Write a child component directly through `write`, with its id taken in
 * sigx's pre-order and its trailing marker. `write` must not decline. When a
 * plugin claims the child's type, or a plugin without `claims` hooks into
 * components, the child goes through sigx's walk as `jsx(type, props, key)`
 * instead, so the plugins see it.
 *
 * Claims by call-site props are not asked: `props` are the child's own, with
 * no plugin's directive among them. Render a call site that has one
 * (`client:load`) with `renderFallback(jsx(…), w)`.
 */
export function writeChild<P>(
    w: SsrWriter,
    type: any,
    props: P,
    write: (props: P, w: SsrWriter) => void,
    key?: string
): void {
    const p = planFor(w.ctx);
    if (p.hooked && (p.undeclared.length > 0 || typeClaimed(p, type))) {
        renderFallback(jsx(type, props as any, key), w);
        return;
    }
    const id = w.ctx.nextId();
    w.ctx.pushComponent(id);
    const m = new WriterMarks(w);
    try {
        write(props, w);
    } catch (e) {
        failWriter(e, m, w, type, id);
    }
    w.write('<!--$c:' + id + '-->');
    w.ctx.popComponent();
}

/** Where the request stood before a writer ran. */
class WriterMarks {
    buf: number;
    len: number;
    lastWasText: boolean;
    pendingAsync: number;
    pendingStreams: number;
    headConfigs: number;
    boundaries: number;

    constructor(w: SsrWriter) {
        this.buf = w.buf.length;
        this.len = w.state.len;
        this.lastWasText = w.state.lastWasText;
        this.pendingAsync = w.ctx._pendingAsync.length;
        this.pendingStreams = w.ctx._pendingStreams.length;
        this.headConfigs = w.ctx._headConfigs.length;
        this.boundaries = w.ctx._boundaries.size;
    }
}

/**
 * Component `id`'s writer threw `e`: take back what it produced and write the
 * error HTML in its place, or throw to the enclosing `errorScope`. The caller
 * goes on as after a render (hooks, marker, id stack).
 */
function failWriter(e: unknown, m: WriterMarks, w: SsrWriter, type: any, id: number): void {
    const ctx = w.ctx;
    w.buf.length = m.buf;
    w.state.len = m.len;
    w.state.lastWasText = m.lastWasText;
    ctx._pendingAsync.length = m.pendingAsync;
    ctx._pendingStreams.length = m.pendingStreams;
    ctx._headConfigs.length = m.headConfigs;
    if (ctx._boundaries.size > m.boundaries) {
        // A Map keeps insertion order: the entries past the mark are the writer's.
        const doomed = Array.from(ctx._boundaries.keys()).slice(m.boundaries);
        for (const key of doomed) ctx._boundaries.delete(key);
    }
    // Descendants that threw didn't pop their ids.
    while (ctx._componentStack.length > 0 && ctx._componentStack[ctx._componentStack.length - 1] !== id) {
        ctx.popComponent();
    }
    const html = writerErrorFallback(e, ctx, w.parentCtx, (type as any).__name || 'Anonymous', id);
    if (html) w.write(html);
}

/** Run `writer`: false when it declined, true when it wrote the component or its error HTML. */
function runWriter(writer: ComponentWriter, props: Record<string, any>, w: SsrWriter, type: any, id: number): boolean {
    const m = new WriterMarks(w);
    try {
        return writer(props, w);
    } catch (e) {
        failWriter(e, m, w, type, id);
        return true;
    }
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
    /** Whether a declaring plugin claims a component type (each type is asked about once). */
    byType: Map<any, boolean> = new Map();
}

const NO_HOOKS = new WriterPlan();

/** The plan of `ctx`'s request, kept on the context. */
function planFor(ctx: SSRContext): WriterPlan {
    const known = ctx._writerPlan as WriterPlan | undefined;
    if (known !== undefined) return known;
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
    const plan = p.hooked ? p : NO_HOOKS;
    ctx._writerPlan = plan;
    return plan;
}

/** Does a declaring plugin claim components of this type? */
function typeClaimed(p: WriterPlan, type: any): boolean {
    const known = p.byType.get(type);
    if (known !== undefined) return known;
    let claims = false;
    for (const plugin of p.declared) {
        const c = plugin.server!.claims!;
        if (c.component && c.component(type)) {
            claims = true;
            break;
        }
    }
    p.byType.set(type, claims);
    return claims;
}

/** Does a declaring plugin claim this component, by its type or its call site? */
function claimed(p: WriterPlan, vnode: VNode): boolean {
    if (typeClaimed(p, vnode.type)) return true;
    for (const plugin of p.declared) {
        const c = plugin.server!.claims!;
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
        if (!runWriter(writer, props, w, vnode.type, id)) return false;
        w.write('<!--$c:' + id + '-->');
        return true;
    }
    if (p.declared.length > 0 && claimed(p, vnode)) return false;
    if (p.undeclared.length === 0) {
        if (!runWriter(writer, props, w, vnode.type, id)) return false;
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
    if (!runWriter(writer, props, w, vnode.type, id)) return { boundary: undefined, state: built };
    for (const plugin of p.undeclared) {
        const appended = plugin.server!.afterRenderComponent?.(id, vnode, '', ctx);
        if (appended) w.write(appended);
    }
    w.write('<!--$c:' + id + '-->');
    return true;
}
