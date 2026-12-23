import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from '@sigx/runtime-dom';
import { component, jsx } from '@sigx/runtime-core';
import { signal } from '@sigx/reactivity';

/**
 * #739: a write that lands on an ancestor's render dependency while that
 * ancestor's render effect is still on the stack — a descendant's setup or
 * onMounted during the ancestor's first (inline) render, or an unmount hook
 * during its patch — must re-render the ancestor once the run unwinds, not
 * be dropped. The ancestor must still never re-enter mid-run.
 */
describe('re-entrant render notifications (#739)', () => {
    let container: HTMLElement;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
        container.remove();
    });

    const hostClass = () => (container.firstElementChild as HTMLElement).className;

    it('a child onMounted write re-renders the host after its first render', () => {
        const theme = signal({ name: 'light' });
        let hostRenders = 0;
        const Host = component((ctx) => () => {
            hostRenders++;
            return jsx('div', { class: theme.name, children: ctx.slots.default?.() });
        });
        const Child = component((ctx) => {
            ctx.onMounted(() => { theme.name = 'dark'; });
            return () => jsx('span', {});
        });

        render(jsx(Host, { children: jsx(Child, {}) }), container);
        expect(theme.name).toBe('dark');
        expect(hostClass()).toBe('dark');
        expect(hostRenders).toBe(2);
    });

    it('a child setup write re-renders the host after its first render', () => {
        const theme = signal({ name: 'light' });
        const Host = component((ctx) => () =>
            jsx('div', { class: theme.name, children: ctx.slots.default?.() }));
        const Child = component(() => {
            theme.name = 'dark';
            return () => jsx('span', {});
        });

        render(jsx(Host, { children: jsx(Child, {}) }), container);
        expect(hostClass()).toBe('dark');
    });

    it('a grandchild onMounted write reaches the root through two running renders', () => {
        const theme = signal({ name: 'light' });
        const Host = component((ctx) => () =>
            jsx('div', { class: theme.name, children: ctx.slots.default?.() }));
        const Middle = component((ctx) => () => jsx('section', { children: ctx.slots.default?.() }));
        const Leaf = component((ctx) => {
            ctx.onMounted(() => { theme.name = 'dark'; });
            return () => jsx('span', {});
        });

        render(jsx(Host, { children: jsx(Middle, { children: jsx(Leaf, {}) }) }), container);
        expect(hostClass()).toBe('dark');
    });

    it('an unmount hook write during the parent patch re-renders the parent once, never nested (#18)', () => {
        const state = signal({ show: true, focused: 1 as number | null });
        let parentRuns = 0;
        let depth = 0;
        let maxDepth = 0;
        const Child = component((ctx) => {
            ctx.onUnmounted(() => {
                if (state.focused === 1) state.focused = null;
            });
            return () => jsx('span', { children: 'child' });
        });
        const Parent = component(() => () => {
            parentRuns++;
            depth++;
            maxDepth = Math.max(maxDepth, depth);
            try {
                return jsx('div', {
                    'data-focused': String(state.focused),
                    children: state.show ? jsx(Child, {}) : null
                });
            } finally {
                depth--;
            }
        });

        render(jsx(Parent, {}), container);
        parentRuns = 0;
        state.show = false;
        expect(maxDepth).toBe(1);
        expect(container.querySelectorAll('span').length).toBe(0);
        expect((container.firstElementChild as HTMLElement).getAttribute('data-focused')).toBe('null');
        expect(parentRuns).toBe(2);
    });

    describe('dev: a render that writes its own dependency stops without throwing (it rendered in 1.0.2)', () => {
        let error: ReturnType<typeof vi.spyOn>;
        beforeEach(() => { error = vi.spyOn(console, 'error').mockImplementation(() => {}); });
        afterEach(() => { vi.restoreAllMocks(); });

        it('on its first render, naming the component once', () => {
            const s = signal({ v: 0 });
            let renders = 0;
            const Loop = component(() => () => {
                if (++renders < 1000) s.v++;
                return jsx('div', { children: String(renders) });
            }, { name: 'Loop' });
            expect(() => render(jsx(Loop, {}), container)).not.toThrow();
            expect(renders).toBeLessThan(200);
            expect(container.textContent).toBe(String(renders));
            expect(error).toHaveBeenCalledTimes(1);
            expect(error.mock.calls[0][0]).toContain('<Loop>');
        });

        it('on a later write, and the rest of the page renders', () => {
            const s = signal({ go: 0, v: 0 });
            let renders = 0;
            const Loop = component(() => () => {
                if (s.go && ++renders < 1000) s.v++;
                return jsx('i', { children: String(s.v) });
            });
            const After = component(() => () => jsx('b', { children: String(s.go) }));
            render(jsx('div', { children: [jsx(Loop, {}), jsx(After, {})] }), container);
            expect(() => { s.go = 1; }).not.toThrow();
            expect(renders).toBeLessThan(200);
            expect(container.querySelector('b')!.textContent).toBe('1');
            expect(error).toHaveBeenCalledTimes(1);
        });

        it.each([100, 1000])('in %i existing components after one write', (count) => {
            const s = signal({ go: 0 });
            const Row = component(() => {
                const own = signal({ v: 0 });
                return () => {
                    if (s.go) own.v++;
                    return jsx('i', { children: String(own.v) });
                };
            });
            const After = component(() => () => jsx('b', { children: String(s.go) }));
            render(jsx('div', { children: [
                ...Array.from({ length: count }, (_, i) => jsx(Row, {}, String(i))), jsx(After, {})
            ] }), container);
            expect(() => { s.go = 1; }).not.toThrow();
            expect(container.querySelector('b')!.textContent).toBe('1');
            expect(error).toHaveBeenCalledTimes(count);
        });

        it('through a child that is mounted anew each time and writes in setup', () => {
            const s = signal({ v: 0 });
            let renders = 0;
            const Child = component(() => {
                if (renders < 1000) s.v++;
                return () => jsx('i', {});
            });
            const Parent = component(() => () => {
                renders++;
                return jsx('div', { 'data-v': s.v, children: jsx(Child, {}, String(renders)) });
            });
            expect(() => render(jsx(Parent, {}), container)).not.toThrow();
            expect(renders).toBeLessThan(200);
            expect(error).toHaveBeenCalledTimes(1);
        });
    });

    it('production: a render that writes its own dependency stops instead of hanging', () => {
        // The queue's runaway guards are dev-only; the bound on owed re-runs
        // is not.
        vi.stubEnv('NODE_ENV', 'production');
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const s = signal({ v: 0 });
        let renders = 0;
        const Loop = component(() => () => {
            // Safety cap: a missing bound fails the test, not the runner.
            if (++renders < 1000) s.v++;
            return jsx('div', { children: String(renders) });
        });
        render(jsx(Loop, {}), container);
        expect(renders).toBeLessThan(200);
        expect(container.textContent).toBe(String(renders));
        expect(error).toHaveBeenCalledTimes(1);

        // Not wedged: a later write renders again, bounded again.
        const before = renders;
        s.v = 0;
        expect(renders).toBeGreaterThan(before);
        expect(renders - before).toBeLessThan(200);
        expect(container.textContent).toBe(String(renders));
    });
});
