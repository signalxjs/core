/**
 * Removed children can be garbage collected while siblings that were mounted
 * together with them live on (#774). Uses the real collector: the links that
 * kept them were invisible to any assertion on the rendered output.
 *
 * The host is plain objects, not happy-dom, so that everything still in memory
 * is held by the renderer.
 */
import { describe, expect, it } from 'vitest';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { component, signal } from 'sigx';
import { createRenderer } from '../src/internals';
import { jsx, Fragment } from '../src/jsx-runtime';

// Works at run time, so the suite needs no flag to run this.
setFlagsFromString('--expose_gc');
const gc = runInNewContext('gc') as () => void;

type HostNode = { parent: HostNode | null; children: HostNode[]; text?: string; props: Record<string, unknown> };

/** Each target by name, held weakly. */
type Refs = Map<string, WeakRef<object>>;

function host() {
    const node = (text?: string): HostNode => ({ parent: null, children: [], text, props: {} });
    const remove = (child: HostNode): void => {
        const siblings = child.parent?.children;
        siblings?.splice(siblings.indexOf(child), 1);
        child.parent = null;
    };
    const { render } = createRenderer<HostNode, HostNode>({
        insert: (child, parent, anchor) => {
            remove(child);
            const at = anchor ? parent.children.indexOf(anchor) : -1;
            parent.children.splice(at < 0 ? parent.children.length : at, 0, child);
            child.parent = parent;
        },
        remove,
        patchProp: (el, key, _prev, next) => { el.props[key] = next; },
        createElement: () => node(),
        createText: (text) => node(text),
        createComment: () => node(),
        setText: (el, text) => { el.text = text; },
        setElementText: (el, text) => { el.text = text; },
        parentNode: (el) => el.parent,
        nextSibling: (el) => el.parent?.children[el.parent.children.indexOf(el) + 1] ?? null
    });
    return { root: node(), render };
}

/**
 * The names still in memory, once `gone` are collected or after many rounds. A
 * WeakRef keeps its target until the running job ends, so each round starts in
 * a new one. No fixed waiting time: a pass ends early, only a leak runs them all.
 */
async function alive(refs: Refs, gone: string[]): Promise<string[]> {
    for (let round = 0; round < 20; round++) {
        await new Promise((resolve) => setImmediate(resolve));
        gc();
        if (gone.every((name) => refs.get(name)!.deref() === undefined)) break;
    }
    return [...refs].filter(([, ref]) => ref.deref() !== undefined).map(([name]) => name);
}

const ALL = ['a', 'b', 'c', 'd', 'e'];

/** Mounts all items, keeps only `kept`, and returns the names still in memory. */
async function drop(kept: string, view: (ids: string[], hold: (id: string) => object) => unknown): Promise<string[]> {
    const refs: Refs = new Map();
    const hold = (id: string): object => {
        const target = { id };
        if (!refs.has(id)) refs.set(id, new WeakRef(target));
        return target;
    };
    const ids = signal<{ list: string[] }>({ list: ALL });
    const App = component(() => () => view(ids.list, hold) as any);
    const { root, render } = host();
    render(jsx(App, {}), root);
    expect([...refs.keys()]).toEqual(ALL);
    ids.list = [kept];
    const left = await alive(refs, ALL.filter((id) => id !== kept));
    // The app is still mounted: collecting everything would prove nothing.
    expect(root.children.length).toBeGreaterThan(0);
    return left;
}

/** Keeps an object for as long as it is mounted, as state made in a setup does. */
const Item = component<{ id: string; hold: (id: string) => object }>(({ props }) => {
    const state = props.hold(props.id);
    return () => jsx('i', { title: (state as { id: string }).id });
}) as any;

const Box = component(({ slots }) => () => jsx('section', { children: slots.default?.() })) as any;

describe('removed children are collected (#774)', () => {
    // The last is patched in the suffix pass, the first in the prefix pass.
    for (const kept of ['a', 'c', 'e']) {
        it(`keyed components, keeping "${kept}"`, async () => {
            expect(await drop(kept, (ids, hold) =>
                jsx('ul', { children: ids.map((id) => jsx(Item, { id, hold, key: id })) }))).toEqual([kept]);
        });
    }

    it('keyed components in a fragment', async () => {
        expect(await drop('c', (ids, hold) =>
            jsx(Fragment, { children: ids.map((id) => jsx(Item, { id, hold, key: id })) }))).toEqual(['c']);
    });

    it('keyed components beside text', async () => {
        expect(await drop('c', (ids, hold) =>
            jsx('p', { children: ['before', ids.map((id) => jsx(Item, { id, hold, key: id })), 'after'] }))).toEqual(['c']);
    });

    it('keyed components in the default slot (#812)', async () => {
        expect(await drop('c', (ids, hold) =>
            jsx(Box, { children: ids.map((id) => jsx(Item, { id, hold, key: id })) }))).toEqual(['c']);
    });

    it('keyed components in a slot of the slots prop (#812)', async () => {
        expect(await drop('c', (ids, hold) => {
            const items = ids.map((id) => jsx(Item, { id, hold, key: id }));
            return jsx(Box, { slots: { default: () => items } });
        })).toEqual(['c']);
    });

    it('keyed elements', async () => {
        const seen = new Set<string>();
        // Only the first render makes the targets: a later one is the new vnode's.
        const left = await drop('c', (ids, hold) =>
            jsx('ul', { children: ids.map((id) => {
                const first = !seen.has(id);
                seen.add(id);
                return jsx('li', { data: first ? hold(id) : null, children: `text ${id}`, key: id });
            }) }));
        expect(left).toEqual([]);
    });
});
