/**
 * Random trees whose components may throw: with SSR writers and without, the
 * HTML must be the same. Seeds are fixed, so every run renders the same trees.
 * Written for the Velt side of #770; `ssr-writers.test.tsx` has the single
 * cases. Writers here throw before their first child: a throw after one uses
 * up the child's ids (see "the known difference" there).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { component, jsx, Fragment, errorScope } from 'sigx';
import { createSSR } from '../src/index';
import { escapeHtml } from '../src/server/render-core';
import { ssrWriter, removeSsrWriter, renderFallback, writeChild, type SsrWriter } from '../src/server/writers';
type P = { t: string; bad?: string; kids?: any; children?: any; items?: string[] };
const boom = (p: { bad?: string }, at: string) => { if (p.bad === at) throw new Error('E-' + at); };
// Leaf: throws in its render before its markup.
const Leaf = component<P>((ctx) => { boom(ctx.props, 'setup'); return () => { boom(ctx.props, 'render'); return <i class="l">{ctx.props.t}</i>; }; }, { name: 'Leaf' });
// Late: its writer throws after half its markup; Box: after its heading, before its children.
const Late = component<P>((ctx) => () => { boom(ctx.props, 'late'); return <b>{ctx.props.t}</b>; }, { name: 'Late' });
const Box = component<P>((ctx) => () => { boom(ctx.props, 'render'); return <section title={ctx.props.t}><h2>{ctx.props.t}</h2>{ctx.slots.default?.()}</section>; }, { name: 'Box' });
const List = component<P>((ctx) => () => <ul>{ctx.props.items!.map((l) => <Leaf t={l} bad={l[0] === '!' ? 'render' : undefined} />)}</ul>, { name: 'List' });
const Scope = component<P>((ctx) => { errorScope({ fallback: (e) => <em>{'F ' + ctx.props.t + ' ' + e.message}</em> }); return () => <div class="s">{ctx.props.t}{ctx.slots.default?.()}</div>; }, { name: 'Scope' });
const Bare = component<P>((ctx) => { errorScope({}); return () => <p>{ctx.slots.default?.()}</p>; }, { name: 'Bare' });
const Self = component<P>((ctx) => { errorScope({ fallback: () => <u>self</u> }); return () => { boom(ctx.props, 'render'); return <a>{ctx.props.t}</a>; }; }, { name: 'Self' });
const BadFb = component<P>((ctx) => { errorScope({ fallback: () => { throw new Error('fb'); } }); return () => <div>{ctx.slots.default?.()}</div>; }, { name: 'BadFb' });
function leafW(p: any, w: SsrWriter): void { boom(p, 'setup'); boom(p, 'render'); w.write('<i class="l">' + escapeHtml(p.t) + '</i>'); }
function attach(kind: number): void {
    ssrWriter(Leaf, (p, w) => { leafW(p, w); return true; });
    ssrWriter(Late, (p, w) => { w.write('<b>'); boom(p, 'late'); w.write(escapeHtml(p.t) + '</b>'); return true; });
    ssrWriter(Box, (p, w) => {
        if (typeof p.children === 'function') return false;
        w.write('<section title="' + escapeHtml(p.t) + '"><h2>' + escapeHtml(p.t) + '</h2>');
        boom(p, 'render');
        if (p.children != null) renderFallback(jsx(Fragment, { children: p.children }), w);
        w.write('</section>'); return true;
    });
    ssrWriter(List, (p, w) => {
        w.write('<ul>');
        for (const l of p.items as string[]) {
            const q = { t: l, bad: l[0] === '!' ? 'render' : undefined };
            if (kind === 1) renderFallback(<Leaf {...q} />, w); else writeChild(w, Leaf, q, leafW);
        }
        w.write('</ul>'); return true;
    });
}
const detach = () => { for (const c of [Leaf, Late, Box, List]) removeSsrWriter(c); };
function tree(seed: number, bad: number): any {
    let s = seed * 48271 + 7; const R = (n: number) => { s = (s * 1103515245 + 12345) & 0x7fffffff; return (s >> 9) % n; };
    let id = 0; const t = () => 'n<' + id++ + '&';
    const nd = (d: number): any => {
        const k = d > 3 ? R(4) : R(12), B = (at: string) => (R(100) < bad ? at : undefined);
        const ch = () => Array.from({ length: 1 + R(3) }, () => nd(d + 1));
        switch (k) {
            case 0: return <Leaf t={t()} bad={B(R(2) ? 'render' : 'setup')} />;
            case 1: return <Late t={t()} bad={B('late')} />;
            case 2: return 'text' + id++;
            case 3: return <List t={t()} items={Array.from({ length: R(4) }, () => (R(100) < bad ? '!' : '') + t())} />;
            case 4: case 5: return <Box t={t()} bad={B('render')}>{ch()}</Box>;
            case 6: case 7: return <Scope t={t()}>{ch()}</Scope>;
            case 8: return <Bare t={t()}>{ch()}</Bare>;
            case 9: return <Self t={t()} bad={B('render')} />;
            case 10: return R(3) ? <div>{ch()}</div> : <BadFb t={t()}>{ch()}</BadFb>;
            default: return jsx(Fragment, { children: ch() });
        }
    };
    // Every third tree has a component at its root, half of them a throwing one.
    if (seed % 3 === 0) return seed % 2 ? <Box t={t()} bad={bad ? 'render' : undefined}>{nd(1)}</Box> : nd(0);
    if (seed % 7 === 1) return <main><Leaf t={t()} bad={bad ? 'render' : undefined} /><Leaf t={t()} />{nd(1)}</main>;
    return <main>{nd(0)}{nd(1)}{nd(1)}</main>;
}
const run = async (t: any, plugins: any[]) => { try { return await createSSR({ plugins }).render(t); } catch (e) { return 'THROWS ' + (e as Error).message; } };
const plug = (): any => ({ name: 'p', server: { resolveBoundary: () => undefined, transformComponentContext: () => undefined, afterRenderComponent: (id: number) => `<!--p${id}-->` } });
describe('trees whose components throw', () => {
    beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
    afterEach(() => { detach(); vi.restoreAllMocks(); });

    for (const bad of [0, 15, 40]) for (const kind of [0, 1]) for (const pl of [0, 1]) {
        const children = kind ? 'renderFallback' : 'writeChild';
        it(`${bad}% throw, list items through ${children}, ${pl ? 'hooks around the writers' : 'no plugin'}`, async () => {
            const plugins = () => (pl ? [plug()] : []);
            const differ: string[] = [];
            let shown = 0, fallbacks = 0;
            for (let seed = 1; seed <= 100; seed++) {
                detach();
                const walk = await run(tree(seed, bad), plugins());
                attach(kind);
                const fast = await run(tree(seed, bad), plugins());
                if (walk.includes('<!--ssr-error:')) shown++;
                if (walk.includes('<em>F ')) fallbacks++;
                if (fast !== walk) differ.push(`seed ${seed}\nwalk ${walk}\nfast ${fast}`);
            }
            expect(`${differ.length} differ ${differ[0] ?? ''}`).toBe('0 differ ');
            // The trees do show errors and scope fallbacks, or this proves nothing.
            if (bad) {
                expect(shown).toBeGreaterThan(20);
                expect(fallbacks).toBeGreaterThan(10);
            } else {
                expect(shown + fallbacks).toBe(0);
            }
        });
    }
});
