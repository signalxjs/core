/**
 * The islands and resume packs declare `claims` (Velt builds' SSR writers):
 * a component either pack acts on renders through sigx's walk even when it has
 * a writer, so its boundary record and state come out as without writers,
 * and every other component keeps its writer. The writers here write a
 * sentinel for a claimed component, so one that reached a writer would show.
 */

import { describe, it, expect } from 'vitest';
import { component } from 'sigx';
import { createSSR } from '../../server-renderer/src/ssr';
import { escapeHtml } from '../../server-renderer/src/server/render-core';
import { ssrWriter, removeSsrWriter } from '../../server-renderer/src/server/writers';
import { resumePlugin } from '../src/plugin';
import { islandsPlugin } from '../../ssr-islands/src/plugin';
import '../../ssr-islands/src/client-directives';

const Label = component<{ text: string }>((ctx) => () => <span class="label">{ctx.props.text}</span>, {
    name: 'Label'
});

/** A transform-shaped resumable counter (as in server-plugin.test.tsx). */
const Counter = component<{ initial?: number }>((ctx) => {
    const count = ((__sigxInit: number) => (ctx.signal as any)(__sigxInit, 'count'))(ctx.props.initial ?? 0);
    return () => <button {...({ 'data-sigx-b': (ctx as any).$sigxB } as any)}>count: {count.value}</button>;
}, { name: 'Counter' });
(Counter as any).__resumeId = 'Counter';
(Counter as any).__resumeMode = 'resume';

function attach(): void {
    ssrWriter(Label, (p, w) => {
        w.write('<span class="label">' + escapeHtml(p.text) + '</span>');
        return true;
    });
    // Never reached: both packs claim every Counter (resume by its stamp, islands
    // where a client:* directive marks the call site).
    ssrWriter(Counter, (_p, w) => {
        w.write('<b>WRITER</b>');
        return true;
    });
}

function detach(): void {
    removeSsrWriter(Label);
    removeSsrWriter(Counter);
}

function page(): any {
    return (
        <div>
            <Label text="a<b" />
            <Counter initial={2} />
            <Counter client:visible initial={3} />
            <Label text="c" client:load />
            <Label text="d" />
        </div>
    );
}

/** `pack` with its resolveBoundary logging the components it is asked about into `seen`. */
function logged<T extends { name: string; server?: any }>(pack: T, seen: string[]): T {
    const resolve = pack.server.resolveBoundary;
    return {
        ...pack,
        server: {
            ...pack.server,
            resolveBoundary(vnode: any, ctx: any) {
                seen.push(`${pack.name} ${vnode.type.__name} ${vnode.props?.text ?? ''}`);
                return resolve(vnode, ctx);
            }
        }
    };
}

describe('SSR writers with the islands and resume packs', () => {
    it('render as without writers; claimed components never reach a writer', async () => {
        const seen: string[] = [];
        const plugins = () => [logged(islandsPlugin(), seen), logged(resumePlugin(), seen)];
        attach();
        const fast = await createSSR({ plugins: plugins() }).render(page());
        const fastSeen = seen.splice(0);
        detach();
        const walk = await createSSR({ plugins: plugins() }).render(page());
        expect(fast).toBe(walk);
        expect(fast).not.toContain('WRITER');
        expect(fast).toContain('"hydrate":"visible"');
        expect(fast).toContain('"state":{"count":2}');
        // The walk asks both packs about every component; with writers, only
        // about the claimed ones (islands claims first, so resume isn't asked
        // about a client:* site islands already claimed).
        expect(seen.filter((s) => s.includes(' Label '))).toHaveLength(5);
        expect(fastSeen.filter((s) => s.includes(' Label '))).toEqual([
            'islands Label c'
        ]);
    });
});
