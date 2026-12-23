/**
 * SSR writers (Velt builds' `writers.ts`): a component with a writer renders
 * the bytes sigx's walk renders, and plugins that hook into components see
 * what they see on the walk: a component a declaring plugin claims takes the
 * walk; a plugin without `claims` has its hooks run around the writer in the
 * walk's order. The module is plain TS, so it runs here under Node too.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { component, jsx, errorScope, Fragment } from 'sigx';
import { getCurrentInstance } from 'sigx/internals';
import { createSSR } from '../src/index';
import type { SSRPlugin } from '../src/plugin';
import { escapeHtml } from '../src/server/render-core';
import {
    ssrWriter,
    removeSsrWriter,
    renderFallback,
    writeChild,
    type SsrWriter
} from '../src/server/writers';

type ItemProps = { label: string };

const Item = component<ItemProps>((ctx) => () => <li class="item">{ctx.props.label}</li>, { name: 'Item' });
const List = component<{ items: string[] }>(
    (ctx) => () => <ul class="list">{ctx.props.items.map((l) => <Item label={l} />)}</ul>,
    { name: 'List' }
);
const Box = component<{ title: string; children?: any }>(
    (ctx) => () => <section><h2>{ctx.props.title}</h2>{ctx.slots.default?.()}</section>,
    { name: 'Box' }
);

function itemW(p: ItemProps, w: SsrWriter): void {
    w.write('<li class="item">' + escapeHtml(p.label) + '</li>');
}

function attach(): void {
    ssrWriter(Item, (p, w) => {
        itemW(p as ItemProps, w);
        return true;
    });
    ssrWriter(List, (p, w) => {
        w.write('<ul class="list">');
        for (const l of p.items as string[]) writeChild(w, Item, { label: l }, itemW);
        w.write('</ul>');
        return true;
    });
    ssrWriter(Box, (p, w) => {
        // A render-prop child is a shape this writer leaves to sigx.
        if (typeof p.children === 'function') return false;
        w.write('<section><h2>' + escapeHtml(p.title) + '</h2>');
        if (p.children != null) renderFallback(jsx(Fragment, { children: p.children }), w);
        w.write('</section>');
        return true;
    });
}

function detach(): void {
    removeSsrWriter(Item);
    removeSsrWriter(List);
    removeSsrWriter(Box);
}

function page(): any {
    return (
        <main>
            <List items={['a&b', '<c>', 'd']} />
            <Box title="t&t">
                <p>inside</p>
                <Item label="slotted" />
            </Box>
            <Box title="fn">{() => <b>render prop</b>}</Box>
            <Item label="last" />
        </main>
    );
}

/** The page's HTML with the writers attached and without, and each run's hook log. */
async function both(plugins: () => SSRPlugin[], tree: () => any = page) {
    const log: string[] = [];
    attach();
    const fast = await createSSR({ plugins: plugins() }).render(tree());
    const fastLog = log.splice(0);
    detach();
    const walk = await createSSR({ plugins: plugins() }).render(tree());
    return { fast, walk, fastLog, walkLog: log.splice(0) };
}

/** A plugin with all three component hooks that logs each call into `log`. */
function probe(log: string[], name: string, extra: Partial<NonNullable<SSRPlugin['server']>> = {}): SSRPlugin {
    return {
        name,
        server: {
            resolveBoundary(vnode, ctx) {
                log.push(`R ${name} ${(vnode.type as any).__name} ${ctx.currentComponentId()}`);
                return undefined;
            },
            transformComponentContext(ctx, vnode) {
                log.push(`T ${name} ${(vnode.type as any).__name} ${ctx.currentComponentId()}`);
            },
            afterRenderComponent(id, vnode) {
                log.push(`A ${name} ${(vnode.type as any).__name} ${id}`);
                return `<!--${name}:${id}-->`;
            },
            ...extra
        }
    };
}

describe('SSR writers', () => {
    it('render the bytes of the walk', async () => {
        const { fast, walk } = await both(() => []);
        expect(fast).toBe(walk);
        expect(fast).toContain('<li class="item">a&amp;b</li>');
    });

    it('a plugin without claims sees every component, in the order of the walk', async () => {
        const log: string[] = [];
        const run = async (withWriters: boolean) => {
            if (withWriters) attach(); else detach();
            const html = await createSSR({ plugins: [probe(log, 'p')] }).render(page());
            return { html, log: log.splice(0) };
        };
        const fast = await run(true);
        const walk = await run(false);
        expect(fast.html).toBe(walk.html);
        expect(fast.log).toEqual(walk.log);
        expect(fast.html).toContain('<!--p:');
        detach();
    });

    it('a declaring plugin is called only for what it claims; claimed components take the walk', async () => {
        const log: string[] = [];
        const claimsBox = (): SSRPlugin => probe(log, 'c', {
            claims: { component: (type: any) => type === Box }
        });
        const run = async (withWriters: boolean) => {
            if (withWriters) attach(); else detach();
            const html = await createSSR({ plugins: [claimsBox()] }).render(page());
            return { html, log: log.splice(0) };
        };
        const fast = await run(true);
        const walk = await run(false);
        // On the walk the plugin's hooks see every component; with writers only
        // the claimed ones (Box) and what renders through the walk (host and
        // slot content is not a component; the slotted Item is under Box).
        expect(walk.log.some((l) => l.includes(' List '))).toBe(true);
        expect(fast.log.some((l) => l.includes(' List '))).toBe(false);
        expect(fast.log.filter((l) => l.includes(' Box '))).toEqual(walk.log.filter((l) => l.includes(' Box ')));
        // The plugin appends a comment for every component it sees, so the bytes
        // differ exactly there; without those comments they are the same.
        const strip = (s: string) => s.replace(/<!--c:\d+-->/g, '');
        expect(strip(fast.html)).toBe(strip(walk.html));
        detach();
    });

    it('writeChild writes a child no plugin claims, without its setup or vnode', async () => {
        const setups: string[] = [];
        const asked: any[] = [];
        const Leaf = component<ItemProps>((ctx) => {
            setups.push(ctx.props.label);
            return () => <li class="item">{ctx.props.label}</li>;
        }, { name: 'Leaf' });
        const Rows = component<{ items: string[] }>(
            (ctx) => () => <ul>{ctx.props.items.map((l) => <Leaf label={l} />)}</ul>,
            { name: 'Rows' }
        );
        const render = async (claim: any) => {
            // Leaf has no writer of its own: on the walk its setup runs.
            ssrWriter(Rows, (p, w) => {
                w.write('<ul>');
                for (const l of p.items as string[]) writeChild(w, Leaf, { label: l }, itemW);
                w.write('</ul>');
                return true;
            });
            const plugin: SSRPlugin = {
                name: 'claims',
                server: {
                    claims: { component: (type: any) => { asked.push(type); return type === claim; } },
                    afterRenderComponent: () => {}
                }
            };
            const html = await createSSR({ plugins: [plugin] }).render(<Rows items={['a', 'b', 'c']} />);
            removeSsrWriter(Rows);
            return { html, setups: setups.splice(0), asked: asked.splice(0) };
        };
        const free = await render(null);
        expect(free.setups).toEqual([]);
        // Each type is asked about once per request.
        expect(free.asked).toEqual([Rows, Leaf]);
        const claimed = await render(Leaf);
        expect(claimed.setups).toEqual(['a', 'b', 'c']);
        expect(claimed.html).toBe(free.html);
    });

    it('a plugin without claims that changes nothing keeps the writer', async () => {
        let written = 0;
        ssrWriter(Item, (p, w) => {
            written++;
            itemW(p as ItemProps, w);
            return true;
        });
        await createSSR({ plugins: [probe([], 'p')] }).render(<div><Item label="x" /><Item label="y" /></div>);
        detach();
        expect(written).toBe(2);
    });

    it('a claim by call-site props sends that call site to the walk', async () => {
        const log: string[] = [];
        const tree = () => <div><Item label="x" /><Item label="y" data-claim="1" /></div>;
        const plugin = (): SSRPlugin => probe(log, 'k', {
            claims: { callSite: (props) => props['data-claim'] !== undefined },
            afterRenderComponent: (id, vnode) => {
                log.push(`A k ${(vnode.type as any).__name} ${id}`);
            }
        });
        attach();
        const fast = await createSSR({ plugins: [plugin()] }).render(tree());
        const fastLog = log.splice(0);
        detach();
        const walk = await createSSR({ plugins: [plugin()] }).render(tree());
        expect(fast).toBe(walk);
        expect(fastLog).toEqual(['R k Item 2', 'T k Item 2', 'A k Item 2']);
    });

    it('a transform that replaces the props hands the component to the walk once', async () => {
        const log: string[] = [];
        const swap = (): SSRPlugin => probe(log, 's', {
            transformComponentContext(ctx, vnode, componentCtx) {
                log.push(`T s ${(vnode.type as any).__name} ${ctx.currentComponentId()}`);
                if ((vnode.type as any) !== Item) return;
                const label = (componentCtx.props as any).label + '!';
                return { ...componentCtx, props: { label } } as any;
            }
        });
        const { fast, walk } = await (async () => {
            attach();
            const f = await createSSR({ plugins: [swap()] }).render(page());
            const fl = log.splice(0);
            detach();
            const wk = await createSSR({ plugins: [swap()] }).render(page());
            expect(fl).toEqual(log.splice(0));
            return { fast: f, walk: wk };
        })();
        expect(fast).toBe(walk);
        expect(fast).toContain('<li class="item">last!</li>');
    });

    it('a boundary resolved around a writer is recorded once, as on the walk', async () => {
        const log: string[] = [];
        const skip = (): SSRPlugin => probe(log, 'b', {
            resolveBoundary(vnode, ctx) {
                log.push(`R b ${(vnode.type as any).__name} ${ctx.currentComponentId()}`);
                return (vnode.type as any) === List ? { flush: 'skip', hydrate: 'load' } : undefined;
            }
        });
        attach();
        const fast = await createSSR({ plugins: [skip()] }).render(page());
        const fastLog = log.splice(0);
        detach();
        const walk = await createSSR({ plugins: [skip()] }).render(page());
        expect(fast).toBe(walk);
        expect(fastLog).toEqual(log.splice(0));
        expect(fast).toMatch(/<div data-boundary="(\d+)" style="display:contents;"><\/div><!--\$c:\1-->/);
    });

    it('a declining writer renders through the walk with the id it has', async () => {
        const { fast, walk } = await both(() => [], () => <Box title="x">{() => <b>rp</b>}</Box>);
        expect(fast).toBe(walk);
    });
});

describe('a writer that throws is isolated like a component that throws', () => {
    // Both forms throw the same error. The writer has already written markup by
    // then; on the walk the render function throws before it returns any.
    const Boom = component<{ why?: string }>((ctx) => () => {
        throw new Error('boom ' + (ctx.props.why ?? ''));
    }, { name: 'Boom' });
    const boomW = (p: { why?: string }, w: SsrWriter): void => {
        w.write('<b>half of it');
        throw new Error('boom ' + (p.why ?? ''));
    };
    // Writes its children through writeChild, a throwing one in the middle.
    const Trio = component(() => () => <ul><Item label="a" /><Boom why="in trio" /><Item label="c" /></ul>, { name: 'Trio' });
    // Reports the component id and instance its siblings left behind.
    const Scoped = component<{ children?: any }>((ctx) => {
        errorScope({ fallback: (e) => <i>caught {e.message}</i> });
        return () => <div>{ctx.slots.default?.()}</div>;
    }, { name: 'Scoped' });

    let errors: ReturnType<typeof vi.spyOn>;
    beforeEach(() => { errors = vi.spyOn(console, 'error').mockImplementation(() => {}); });
    afterEach(() => {
        errors.mockRestore();
        detach();
        removeSsrWriter(Boom);
        removeSsrWriter(Trio);
    });

    /** Render with writers and without; the HTML, `onError` calls and hook logs must agree. */
    async function same(tree: () => any, withProbe = false): Promise<string> {
        const run = async () => {
            const log: string[] = [];
            const seen: string[] = [];
            const ssr = createSSR({ plugins: withProbe ? [probe(log, 'p')] : [] });
            const ctx = ssr.createContext({
                onError: (e, info) => { seen.push(`${e.message} ${info.componentName} ${info.componentId}`); }
            });
            const html = await ssr.render(tree(), ctx).catch((e: Error) => 'REJECTED ' + e.message);
            return { html, log, seen, id: ctx.currentComponentId(), instance: getCurrentInstance(), boundaries: [...ctx.boundaries()] };
        };
        attach();
        ssrWriter(Boom, (p, w) => { boomW(p as any, w); return true; });
        ssrWriter(Trio, (_p, w) => {
            w.write('<ul>');
            writeChild(w, Item, { label: 'a' }, itemW);
            writeChild(w, Boom, { why: 'in trio' }, boomW);
            writeChild(w, Item, { label: 'c' }, itemW);
            w.write('</ul>');
            return true;
        });
        const fast = await run();
        detach();
        removeSsrWriter(Boom);
        removeSsrWriter(Trio);
        const walk = await run();
        expect(fast).toEqual(walk);
        expect(walk.id).toBeUndefined();
        expect(fast.html).not.toContain('half of it');
        return fast.html;
    }

    it('between two siblings', async () => {
        const html = await same(() => <main><Item label="before" /><Boom /><Item label="after" /></main>);
        expect(html).toContain('<!--ssr-error:2-->');
        expect(html).toContain('<li class="item">after</li>');
    });

    it('between two siblings, with a plugin whose hooks run around the writer', async () => {
        await same(() => <main><Item label="before" /><Boom /><Item label="after" /></main>, true);
    });

    it('as the root', async () => {
        expect(await same(() => <Boom why="root" />)).toContain('<!--ssr-error:1-->');
    });

    it('through writeChild: its siblings and its own id stay', async () => {
        const html = await same(() => <main><Trio /><Item label="after" /></main>);
        expect(html).toMatch(/<!--ssr-error:3-->[^]*<!--\$c:3--><li class="item">c<\/li><!--\$c:4-->/);
    });

    it('inside an errorScope, directly and through writeChild', async () => {
        expect(await same(() => <main><Scoped><p>x</p><Boom why="1" /></Scoped><Item label="after" /></main>)).toContain('caught');
        expect(await same(() => <main><Scoped><Trio /></Scoped><Item label="after" /></main>)).toContain('caught');
        await same(() => <main><Scoped><Boom why="2" /></Scoped><Item label="after" /></main>, true);
    });

    it('leaves the id stack right for the components after it', async () => {
        const ids: (number | undefined)[] = [];
        const spy: SSRPlugin = {
            name: 'spy',
            server: { afterRenderComponent: (id, _v, _h, ctx) => { ids.push(id, ctx.currentComponentId()); } }
        };
        attach();
        ssrWriter(Boom, (p, w) => { boomW(p as any, w); return true; });
        await createSSR({ plugins: [spy] }).render(<main><Boom /><Item label="after" /></main>);
        expect(ids).toEqual([1, 1, 2, 2]);
    });

    it('the known difference: ids of children written before the throw are not given out again', async () => {
        const Holder = component(() => () => { throw new Error('boom'); }, { name: 'Holder' });
        const tree = () => <main><Holder /><Item label="after" /></main>;
        const walk = await createSSR().render(tree());
        ssrWriter(Holder, (_p, w) => {
            writeChild(w, Item, { label: 'x' }, itemW);
            throw new Error('boom');
        });
        const fast = await createSSR().render(tree());
        expect(walk).toContain('after</li><!--$c:2-->');
        expect(fast).toBe(walk.replace('<!--$c:2-->', '<!--$c:3-->'));
    });

    it('undoes what a fallback child had registered', async () => {
        const Late = component<{ n: number }>((ctx) => () => <s>{ctx.props.n}</s>, { name: 'Late' });
        const island: SSRPlugin = {
            name: 'island',
            server: {
                claims: { component: (type: any) => type === Late },
                resolveBoundary: (vnode) => ((vnode.type as any) === Late ? { hydrate: 'load' } : undefined)
            }
        };
        const Holder = component(() => () => { throw new Error('boom'); }, { name: 'Holder' });
        ssrWriter(Holder, (_p, w) => {
            renderFallback(<Late n={1} />, w);
            throw new Error('boom');
        });
        const ssr = createSSR({ plugins: [island] });
        const ctx = ssr.createContext();
        const html = await ssr.render(<Holder />, ctx);
        expect(html).not.toContain('<s>');
        expect([...ctx.boundaries()]).toEqual([]);
    });

    it('a child that suspends in renderFallback fails its writer only, and leaves no instance or id behind', async () => {
        const Slow = component((async () => { await Promise.resolve(); return () => <s>late</s>; }) as any, { name: 'Slow' });
        const Holder = component(() => () => <Slow />, { name: 'Holder' });
        ssrWriter(Holder, (_p, w) => { renderFallback(<Slow />, w); return true; });
        attach();
        const ssr = createSSR();
        const ctx = ssr.createContext();
        const html = await ssr.render(<main><Holder /><Item label="after" /></main>, ctx);
        expect(html).toContain('<!--ssr-error:1-->');
        expect(html).toContain('<li class="item">after</li>');
        expect(getCurrentInstance()).toBeNull();
        expect(ctx.currentComponentId()).toBeUndefined();
    });
});
