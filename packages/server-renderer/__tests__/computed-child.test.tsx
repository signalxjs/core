import { describe, it, expect } from 'vitest';
import { computed, jsx, signal } from 'sigx';
import { renderToString } from '../src/server/index';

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
});
