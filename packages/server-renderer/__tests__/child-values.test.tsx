/**
 * What an object that is not a vnode does as a child: nothing, in every place a
 * value enters a tree, and the same on the client, on the server and when the
 * client hydrates the server's markup.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { component, computed, defineApp, jsx, Portal, render, signal, type Define } from 'sigx';
import { jsxSoleChild, jsxTemplate } from 'sigx/jsx-runtime';
import { renderToStream, renderToString } from '../src/server/index';
import { hydrate } from '../src/client/index';

const plain = (type: unknown = 'b'): any =>
    JSON.parse(JSON.stringify({ type, props: { title: 't' }, key: null, children: [{ type: 'i', props: {} }], dom: null }));

const Outlet = component<Define.Slot<'default'> & Define.Slot<'side'>>(({ slots }) => () => <section>{slots.default?.()}{slots.side?.()}</section>);
const Returns = component<Define.Prop<'content', unknown>>(({ props }) => () => props.content as any);

/** Every place a value can be put, by name. */
const places: Record<string, (value: any) => any> = {
    'a single child': (v) => <p>{v}</p>,
    'a child among others': (v) => <p>a{v}<u>z</u></p>,
    'an item of a list': (v) => <p>{['a', v, <u>z</u>]}</p>,
    'an item of a nested list': (v) => <p>{[['a', [v]]]}<u>z</u></p>,
    'a computed': (v) => <p>{computed(() => v)}</p>,
    'a computed among others': (v) => <p>a{computed(() => v)}</p>,
    'a child of a fragment': (v) => <p><>{v}<u>z</u></></p>,
    'a slot': (v) => <Outlet>{v}</Outlet>,
    'a slot, among others': (v) => <Outlet><u>z</u>{v}</Outlet>,
    'a slot by name': (v) => <Outlet slots={{ side: () => v }} />,
    'a render prop': (v) => <Outlet>{() => v}</Outlet>,
    "a component's result": (v) => <div><Returns content={v} /><u>z</u></div>,
    "an item of a component's result": (v) => <div><Returns content={['a', v, <u>z</u>]} /></div>,
};

const markup = (html: string): string => html.replace(/<!--.*?-->/g, '');
const elements = (html: string): string => markup(html).replace(/<\/?(?:div|p|section|u)>|a|z/g, '');

async function streamed(element: any): Promise<string> {
    const reader = renderToStream(element).getReader();
    let html = '';
    for (;;) {
        const { done, value } = await reader.read();
        if (done) return html.replace(/<script>.*<\/script>$/s, '');
        html += typeof value === 'string' ? value : new TextDecoder().decode(value);
    }
}

let warn: ReturnType<typeof vi.spyOn>;
let container: HTMLElement;
beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    container = document.createElement('div');
    document.body.append(container);
});
afterEach(() => {
    container.remove();
    vi.restoreAllMocks();
});
const notAChild = () => warn.mock.calls.filter(([m]: unknown[]) => String(m).includes('not a vnode')).length;

describe.each(Object.entries(places))('an object that is not a vnode, as %s', (_place, put) => {
    for (const [name, value] of [['shaped like one', () => plain()], ['of another shape', () => ({ label: 'x' })]] as const) {
        it(`${name}: renders nothing, with a warning`, async () => {
            render(put(value()), container);
            expect(elements(container.innerHTML)).toBe('');
            expect(notAChild()).toBeGreaterThan(0);

            warn.mockClear();
            const html = await renderToString(put(value()));
            expect(markup(html)).toBe(markup(container.innerHTML));
            expect(notAChild()).toBeGreaterThan(0);
            expect(markup(await streamed(put(value())))).toBe(markup(html));
        });
    }

    it('hydrates what the server rendered, and takes a vnode later', async () => {
        const state = signal({ value: plain() as any });
        const View = component(() => () => <main>{put(state.value)}</main>);
        container.innerHTML = await renderToString(<View />);
        const main = container.querySelector('main')!;
        const before = markup(container.innerHTML);
        hydrate(<View />, container);
        expect(container.querySelector('main')).toBe(main);
        expect(markup(container.innerHTML)).toBe(before);
        expect(warn.mock.calls.filter(([m]: unknown[]) => /hydrat|mismatch|expected/i.test(String(m)))).toEqual([]);

        state.value = <em>later</em>;
        await Promise.resolve();
        await Promise.resolve();
        expect(container.querySelectorAll('em')).toHaveLength(1);
        expect(container.querySelector('b')).toBeNull();
    });
});

describe('a root that is not a vnode', () => {
    it('renders nothing', async () => {
        render(plain(), container);
        expect(container.innerHTML).toBe('');
        expect(await renderToString(plain())).toBe('');
        expect(await streamed(plain())).toBe('');
        container.innerHTML = '<p>kept</p>';
        hydrate(plain(), container);
        expect(container.innerHTML).toBe('<p>kept</p>');
        expect(notAChild()).toBe(4);
        container.innerHTML = '';
    });

    it('takes the place of what was there', () => {
        render(<p>first</p>, container);
        render(plain(), container);
        expect(container.innerHTML).toBe('');
    });
});

describe('the other kinds of value', () => {
    const values: [string, () => any, string][] = [
        ['a function', () => () => 'x', ''],
        ['a string', () => 'text', 'text'],
        ['a number', () => 7, '7'],
        ['true', () => true, ''],
        ['a plain object', () => plain(), ''],
    ];

    it.each(values)('%s as a child', async (_name, value, expected) => {
        for (const put of [places['a single child'], places['a child among others'], places['an item of a list']]) {
            const target = document.createElement('div');
            render(put(value()), target);
            const around = put === places['a single child'] ? ['<p>', '</p>'] : ['<p>a', '<u>z</u></p>'];
            expect(markup(target.innerHTML)).toBe(around.join(expected));
            expect(markup(await renderToString(put(value())))).toBe(around.join(expected));
        }
    });

    it.each(values)('%s as a root', async (_name, value, expected) => {
        render(value(), container);
        expect(markup(container.innerHTML)).toBe(expected);
        expect(markup(await renderToString(value()))).toBe(expected);
    });

    it.each(values)("%s as a component's result", async (_name, value, expected) => {
        render(<Returns content={value()} />, container);
        expect(markup(container.innerHTML)).toBe(expected);
        expect(markup(await renderToString(<Returns content={value()} />))).toBe(expected);
    });
});

describe('precompiled server markup', () => {
    it('leaves the object out', async () => {
        expect(await renderToString(jsxTemplate(['<p>', '</p>'], [plain()]))).toBe('<p><!----></p>');
        expect(await renderToString(jsxTemplate(['<p>', '</p>'], [jsxSoleChild(plain())]))).toBe('<p></p>');
    });
});

describe('a portal', () => {
    it('leaves the object out', () => {
        render(<Portal to={container}>{plain()}</Portal>, document.createElement('div'));
        expect(container.querySelector('b')).toBeNull();
    });
});

describe('vnodes that took a detour', () => {
    const detours: Record<string, (vnode: any) => any> = {
        'a copy': (v) => ({ ...v }),
        'a copy with other props': (v) => ({ ...v, props: { ...v.props, title: 'c' } }),
        'a signal property': (v) => signal({ v }).v,
        'an item of a signal list': (v) => signal([v])[0],
        'a computed': (v) => computed(() => v),
        'a list in a signal': (v) => signal({ list: [v] }).list,
    };
    it.each(Object.entries(detours))('%s still renders', async (_name, detour) => {
        for (const put of Object.values(places)) {
            container.innerHTML = '';
            const target = document.createElement('div');
            render(put(detour(jsx('em', { children: 'x' }))), target);
            expect(target.querySelectorAll('em')).toHaveLength(1);
            expect(notAChild()).toBe(0);
        }
        const html = await renderToString(<p>{detour(jsx('em', { children: 'x' }))}</p>);
        expect(html).toContain('>x</em>');
    });

    it('an app, a component and an array of vnodes are fine', async () => {
        const App = component(() => () => [<p>1</p>, 'text', null, <p>2</p>]);
        defineApp(<App />).mount(container);
        expect(markup(container.innerHTML)).toBe('<p>1</p>text<p>2</p>');
        expect(markup(await renderToString(<App />))).toBe('<p>1</p>text<p>2</p>');
        expect(notAChild()).toBe(0);
    });
});
