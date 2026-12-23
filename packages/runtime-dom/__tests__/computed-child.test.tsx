/**
 * A `computed` child beside siblings, through values that render nothing.
 * `null` and `false` normalize to no child, so the child's place is a comment.
 */
import { describe, it, expect } from 'vitest';
import { render } from '@sigx/runtime-dom';
import { component, jsx } from '@sigx/runtime-core';
import { computed, signal } from '@sigx/reactivity';

describe('computed child', () => {
    it('goes null -> text -> false in place, and its siblings stay', () => {
        const value = signal<{ v: string | null | false }>({ v: null });
        const child = computed(() => value.v);
        const App = component(() => () => jsx('p', {
            children: [jsx('b', { children: 'a' }), child as any, jsx('i', { children: 'z' })]
        }));
        const container = document.createElement('div');
        render(jsx(App, {}), container);
        const p = container.querySelector('p')!;
        const [b, i] = [p.querySelector('b'), p.querySelector('i')];
        const middle = () => p.childNodes[1];

        expect(p.childNodes).toHaveLength(3);
        expect(middle().nodeType).toBe(Node.COMMENT_NODE);

        value.v = 'text';
        expect(p.textContent).toBe('atextz');
        expect(middle().nodeType).toBe(Node.TEXT_NODE);

        value.v = false;
        expect(p.textContent).toBe('az');
        expect(p.childNodes).toHaveLength(3);
        expect(middle().nodeType).toBe(Node.COMMENT_NODE);
        expect(p.querySelector('b')).toBe(b);
        expect(p.querySelector('i')).toBe(i);
    });

    it('renders every item of a list, and keeps them as it grows and shrinks (#800)', () => {
        const items = signal<{ v: string[] }>({ v: [] });
        const child = computed(() => items.v.map((id) => jsx('u', { children: id }, id)));
        const App = component(() => () => jsx('p', {
            children: [jsx('b', { children: 'a' }), child as any, jsx('i', { children: 'z' })]
        }));
        const container = document.createElement('div');
        render(jsx(App, {}), container);
        const p = container.querySelector('p')!;
        const last = p.querySelector('i');
        expect(p.textContent).toBe('az');

        items.v = ['1'];
        expect(p.textContent).toBe('a1z');
        const one = p.querySelector('u');

        items.v = ['1', '2'];
        expect(p.textContent).toBe('a12z');
        expect(p.querySelector('u')).toBe(one);

        items.v = ['2', '1', '3'];
        expect(p.textContent).toBe('a213z');
        expect(p.querySelectorAll('u')[1]).toBe(one);

        items.v = [];
        expect(p.textContent).toBe('az');
        expect(p.querySelector('i')).toBe(last);
    });
});
