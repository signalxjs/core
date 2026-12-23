import { describe, it, expect } from 'vitest';
import { component, computed, jsx, signal } from 'sigx';
import { renderToString } from '../src/server/index';
import { hydrate } from '../src/client/hydrate-core';
import { createSSRContainer, nextTick } from './test-utils';

describe('computed child on the server', () => {
    it('renders null, text and false beside siblings', async () => {
        const value = signal<{ v: string | null | false }>({ v: null });
        const child = computed(() => value.v);
        const html = () => renderToString(jsx('p', {
            children: [jsx('b', { children: 'a' }), child as any, jsx('i', { children: 'z' })]
        }));
        const empty = await html();
        expect(empty).toMatch(/^<p><b>a<\/b>(<!--.*?-->)?<i>z<\/i><\/p>$/);

        value.v = 'text';
        expect((await html()).replace(/<!--.*?-->/g, '')).toBe('<p><b>a</b>text<i>z</i></p>');

        value.v = false;
        expect(await html()).toBe(empty);
    });

    it('renders a list like a plain array, and hydrates it (#800)', async () => {
        const items = signal<{ v: string[] }>({ v: ['1', '2'] });
        const list = () => items.v.map((id) => jsx('u', { children: id }, id));
        const App = (child: () => unknown) => component(() => () => jsx('p', {
            children: [jsx('b', { children: 'a' }), child() as any, jsx('i', { children: 'z' })]
        }));
        const wrapped = computed(list);
        const Computed = App(() => wrapped);
        const html = await renderToString(jsx(Computed, {}));
        expect(html).toBe(await renderToString(jsx(App(list), {})));
        expect(html).toContain('<u>1</u><u>2</u>');

        const container = createSSRContainer(html);
        const nodes = [...container.querySelectorAll('u')];
        hydrate(jsx(Computed, {}), container);
        await nextTick();
        expect([...container.querySelectorAll('u')]).toEqual(nodes);

        items.v = ['1', '2', '3'];
        expect(container.querySelector('p')!.textContent).toBe('a123z');
        expect(container.querySelector('u')).toBe(nodes[0]);
    });
});
