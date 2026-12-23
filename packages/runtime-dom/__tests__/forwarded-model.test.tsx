/** @jsxImportSource @sigx/runtime-core */
/**
 * A component that hands its model on to a native element
 * (`<input model={props.model}>`) must write through the handler that came
 * with it: that is where the caller's `onUpdate:modelValue` and its
 * `modelModifiers` live.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { component, createModel, jsx, registerModelModifier, registerModelProcessor, render, signal, type JSXElement } from 'sigx';

let host: HTMLElement;
beforeEach(() => { host = document.createElement('div'); document.body.append(host); });
afterEach(() => { render(null as any, host); host.remove(); });

// Untyped on purpose: the types reject modifiers and listeners in places where they work.
const wrap = (el: (props: any) => JSXElement): any => component<any>(({ props }: any) => () => el(props));

// Fires what a user would, on the first matching control.
function enter(value: any, selector = 'input,textarea,select', event = 'input') {
    const el = host.querySelector<any>(selector)!;
    if (Array.isArray(value)) for (const o of el.options) o.selected = value.includes(o.value);
    else if (typeof value === 'boolean') el.checked = value;
    else el.value = value;
    el.dispatchEvent(new Event(event, { bubbles: true }));
}
const options = ['a', 'b', 'c'].map(v => <option value={v}>{v}</option>);

const cases: [name: string, el: (p: any) => JSXElement, initial: any, act: () => void, written: any][] = [
    ['text input', p => <input {...{ model: p.model }} />, 'a', () => enter('b'), 'b'],
    ['number input', p => <input type="number" {...{ model: p.model }} />, 1, () => enter('2'), 2],
    ['textarea', p => <textarea {...{ model: p.model }} />, 'a', () => enter('b'), 'b'],
    ['select', p => <select {...{ model: p.model }}>{options}</select>, 'a', () => enter('b', 'select', 'change'), 'b'],
    ['multiple select', p => <select multiple {...{ model: p.model }}>{options}</select>, ['a'], () => enter(['a', 'c'], 'select', 'change'), ['a', 'c']],
    ['checkbox', p => <input type="checkbox" {...{ model: p.model }} />, false, () => enter(true, 'input', 'change'), true],
    ['array checkbox, adding', p => <input type="checkbox" value="b" {...{ model: p.model }} />, ['a'], () => enter(true, 'input', 'change'), ['a', 'b']],
    ['array checkbox, removing', p => <input type="checkbox" value="a" {...{ model: p.model }} />, ['a', 'b'], () => enter(false, 'input', 'change'), ['b']],
    ['radio', p => <input type="radio" value="b" {...{ model: p.model }} />, 'a', () => enter(true, 'input', 'change'), 'b'],
];

describe('a model handed on to a native element', () => {
    for (const [name, el, initial, act, written] of cases) {
        const Leaf = wrap(el);
        const Middle = wrap(p => <Leaf model={p.model} />);

        for (const [depth, Comp] of [['one component', Leaf], ['two components', Middle]] as const) {
            it(`${name}, through ${depth}: writes, and tells the caller once`, () => {
                const state = signal<{ v: any }>({ v: initial });
                const onUpdate = vi.fn();
                render(<Comp model={() => state.v} {...{ 'onUpdate:modelValue': onUpdate }} />, host);
                act();
                expect(state.v).toEqual(written);
                expect(onUpdate.mock.calls).toEqual([[written]]);
            });
        }
    }

    it("applies the caller's modifiers and the element's own, each once, the element's first", () => {
        const offA = registerModelModifier('addA', { transform: v => v + 'A' });
        const offB = registerModelModifier('addB', { transform: v => v + 'B' });
        try {
            const state = signal({ v: '' });
            const Field = wrap(p => <input {...{ model: p.model, modelModifiers: { addB: true } as any }} />);
            render(<Field {...{ model: () => state.v, modelModifiers: { addA: true } }} />, host);
            enter('x');
            expect(state.v).toBe('xBA');
        } finally { offA(); offB(); }
    });

    it('calls the listener on the element after the write, and the caller first', () => {
        const state = signal({ v: 'a' });
        const calls: string[] = [];
        const Field = wrap(p => <input {...{ model: p.model, 'onUpdate:modelValue': (v: string) => calls.push(`inner ${v} ${state.v}`) }} />);
        render(<Field model={() => state.v} {...{ 'onUpdate:modelValue': (v: string) => calls.push(`outer ${v} ${state.v}`) }} />, host);
        enter('b');
        expect(calls).toEqual(['outer b b', 'inner b b']);
    });

    it('keeps a listener set on a component in between', () => {
        const state = signal({ v: 'a' });
        const calls: string[] = [];
        const Leaf = wrap(p => <input {...{ model: p.model }} />);
        const Middle = wrap(p => <Leaf model={p.model} {...{ 'onUpdate:modelValue': (v: string) => calls.push('middle ' + v) }} />);
        render(<Middle model={() => state.v} {...{ 'onUpdate:modelValue': (v: string) => calls.push('outer ' + v) }} />, host);
        enter('b');
        expect(state.v).toBe('b');
        expect(calls).toEqual(['outer b', 'middle b']);
    });

    for (const depth of [1, 2]) {
        it(`calls the caller once when ${depth} component(s) pass their own onUpdate:modelValue along`, () => {
            const off = registerModelModifier('addA', { transform: v => v + 'A' });
            try {
                const state = signal({ v: '' });
                const onUpdate = vi.fn();
                const Leaf = wrap(p => <input {...{ model: p.model, 'onUpdate:modelValue': p['onUpdate:modelValue'] }} />);
                const Middle = wrap(p => <Leaf model={p.model} {...{ 'onUpdate:modelValue': p['onUpdate:modelValue'] }} />);
                const Comp = depth === 1 ? Leaf : Middle;
                render(<Comp {...{ model: () => state.v, modelModifiers: { addA: true }, 'onUpdate:modelValue': onUpdate }} />, host);
                enter('b');
                expect(state.v).toBe('bA');
                expect(onUpdate.mock.calls).toEqual([['bA']]);
            } finally { off(); }
        });
    }

    for (const key of ['v', 'value']) it(`goes through the model's handler when the bound object has an onUpdate:${key} of its own`, () => {
        const off = registerModelModifier('addA', { transform: v => v + 'A' });
        try {
            const own = vi.fn();
            const listener = vi.fn();
            const bound = { [key]: '', [`onUpdate:${key}`]: own };
            const Field = wrap(p => <input {...{ model: p.model }} />);
            render(<Field {...{ model: [bound, key], modelModifiers: { addA: true }, 'onUpdate:modelValue': listener }} />, host);
            enter('b');
            expect(own.mock.calls).toEqual([['bA']]);
            expect(listener.mock.calls).toEqual([['bA']]);
        } finally { off(); }
    });

    it('array checkbox: the caller hears the new array, the element its own boolean', () => {
        const state = signal({ v: ['a'] });
        const outer = vi.fn(), inner = vi.fn();
        const Field = wrap(p => <input type="checkbox" value="b" {...{ model: p.model, 'onUpdate:modelValue': inner } as any} />);
        render(<Field model={() => state.v} {...{ 'onUpdate:modelValue': outer }} />, host);
        enter(true, 'input', 'change');
        expect(outer.mock.calls).toEqual([[['a', 'b']]]);
        expect(inner.mock.calls).toEqual([[true]]);
    });

    it('a handler that refuses the value keeps the state as it was', () => {
        const state = signal({ v: 'a' });
        const model = createModel<string>([state, 'v'], v => { if (v !== 'no') state.v = v; });
        render(<input {...{ model }} />, host);
        enter('no');
        expect(state.v).toBe('a');
        enter('yes');
        expect(state.v).toBe('yes');
    });

    it('writes once when the bound object itself forwards to the handler', () => {
        const write = vi.fn();
        const holder = { get value() { return 'a'; }, set value(v: string) { write(v); } };
        render(<input {...{ model: createModel<string>([holder, 'value'], write) }} />, host);
        enter('b');
        expect(write.mock.calls).toEqual([['b']]);
    });

    it('still follows the state', async () => {
        const state = signal({ v: 'a' });
        const Field = wrap(p => <input {...{ model: p.model }} />);
        render(<Field model={() => state.v} />, host);
        state.v = 'z';
        await Promise.resolve();
        expect(host.querySelector('input')!.value).toBe('z');
    });

    it('works through a processor somebody else registered', () => {
        registerModelProcessor((type, props, [obj, key]) => {
            if (type !== 'x-field') return false;
            props.value = obj[key];
            props['onUpdate:modelValue'] = (v: any) => { obj[key] = v; };
            return true;
        });
        const state = signal({ v: 'a' });
        const onUpdate = vi.fn();
        const captured: any[] = [];
        const Field = wrap(p => { const el = jsx('x-field', { model: p.model }) as any; captured.push(el.props); return el; });
        render(<Field {...{ model: () => state.v, modelModifiers: { trim: true }, 'onUpdate:modelValue': onUpdate }} />, host);
        captured[0]['onUpdate:modelValue'](' b ');
        expect(state.v).toBe('b');
        expect(onUpdate.mock.calls).toEqual([['b']]);
    });

    for (const [path, props] of [['the generic fallback', (m: any) => ({ model: m })], ['model:name', (m: any) => ({ 'model:title': m })]] as const) {
        it(`${path}: the caller, its modifiers and the element's listener all count, once`, () => {
            const state = signal({ v: 'a' });
            const outer = vi.fn(), inner = vi.fn();
            const event = path === 'model:name' ? 'onUpdate:title' : 'onUpdate:modelValue';
            let el: any;
            const Field = wrap(p => el = jsx('x-plain', { ...props(p.model), [event]: inner }) as any);
            render(<Field {...{ model: () => state.v, modelModifiers: { trim: true }, 'onUpdate:modelValue': outer }} />, host);
            el.props[event](' b ');
            expect(state.v).toBe('b');
            expect(outer.mock.calls).toEqual([['b']]);
            expect(inner).toHaveBeenCalledTimes(1);
        });
    }
});
