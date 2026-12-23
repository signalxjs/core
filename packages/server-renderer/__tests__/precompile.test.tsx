/**
 * The JSX runtime's SSR precompile exports (runtime-core/src/jsx-precompile.ts):
 * a tree written as `jsxTemplate`/`jsxTemplateString` strings, the way a
 * precompiling compiler writes it, renders the same HTML as the same tree
 * built with `jsx()`: text separators, placeholders, hydration markers and
 * attributes included.
 */
import { describe, it, expect } from 'vitest';
import {
    component,
    jsx,
    jsxTemplate,
    jsxTemplateString,
    jsxEscape,
    jsxEscapeString,
    jsxAttr,
    jsxSoleChild,
    jsxTextSeparator,
    jsxSoleEmpty,
    jsxVoidElements,
    jsxRuntimeAttributes,
    Template,
    type JSXElement
} from 'sigx';
import { render } from 'sigx';
import { renderToString, renderToStream } from '../src/server/index';

async function streamed(element: JSXElement): Promise<string> {
    let html = '';
    for await (const chunk of renderToStream(element)) html += chunk;
    return html;
}

/** Both renders of the precompiled form equal the `jsx()` form's string render. */
async function expectSame(generic: JSXElement, precompiled: JSXElement): Promise<string> {
    const want = await renderToString(generic);
    expect(await renderToString(precompiled)).toBe(want);
    expect(await streamed(precompiled)).toBe(await streamed(generic));
    return want;
}

const Name = component<{ name: string }>((ctx) => () => ctx.props.name);
const Box = component<{ children?: JSXElement }>((ctx) => () => <section>{ctx.slots.default?.()}</section>);

describe('SSR precompile exports', () => {
    it('declare the constants a compiler reads', () => {
        expect(jsxTextSeparator).toBe('<!--t-->');
        expect(jsxSoleEmpty).toBe('');
        expect(jsxVoidElements.split(' ')).toContain('param');
        expect(jsxRuntimeAttributes.split(' ')).toEqual(['ref', 'model', 'model:', 'modelModifiers', 'use:', 'client:', 'slot']);
    });

    it('a table row: dynamic attributes and text, no slots', async () => {
        const row = { id: 7, name: 'Ada <A>', active: true, score: 3.14159 };
        const generic = (
            <tr class={row.active ? 'row active' : 'row'}>
                <td>{String(row.id)}</td>
                <td>{row.name}</td>
                <td><span style={{ color: 'red', fontSize: '2px' }}>{row.score.toFixed(2)}</span></td>
            </tr>
        );
        const precompiled = jsxTemplateString(
            `<tr${jsxAttr('class', row.active ? 'row active' : 'row')}><td>${jsxEscapeString(String(row.id))}</td>`
            + `<td>${jsxEscapeString(row.name)}</td>`
            + `<td><span${jsxAttr('style', { color: 'red', fontSize: '2px' })}>${jsxEscapeString(row.score.toFixed(2))}</span></td></tr>`
        );
        const html = await expectSame(generic, precompiled);
        expect(html).toBe('<tr class="row active"><td>7</td><td>Ada &lt;A&gt;</td><td><span style="color:red;font-size:2px;">3.14</span></td></tr>');
    });

    it('adjacent text inside a string carries the separator the compiler writes', async () => {
        const n = 3;
        await expectSame(<p>Count: {n}{'x'}</p>, jsxTemplateString(`<p>Count: <!--t-->${n}<!--t-->${jsxEscape('x')}</p>`));
    });

    it('null and booleans among siblings are placeholders', async () => {
        const a = 'a';
        const html = await expectSame(
            <p>{a}{null}{false}{undefined}{a}</p>,
            jsxTemplateString(`<p>${jsxEscape(a)}${jsxEscape(null)}${jsxEscape(false)}${jsxEscape(undefined)}${jsxEscape(a)}</p>`)
        );
        expect(html).toBe('<p>a<!----><!----><!---->a</p>');
    });

    it('text next to a slot: the renderer writes the separator at the string edges', async () => {
        // Name renders plain text; its hydration marker follows it.
        const html = await expectSame(
            <p>x<Name name="ada" />y{'z'}</p>,
            jsxTemplate(['<p>x', `y<!--t-->${jsxEscape('z')}</p>`], [jsx(Name, { name: 'ada' })])
        );
        expect(html).toBe('<p>x<!--t-->ada<!--$c:1-->y<!--t-->z</p>');
    });

    it('a text slot between strings is separated on both sides', async () => {
        const s: JSXElement = 'mid';
        await expectSame(<p>a{s}b</p>, jsxTemplate(['<p>a', 'b</p>'], [s]));
    });

    it('slots that are null, arrays, nested arrays and components among siblings', async () => {
        const items = ['p', 'q'];
        const nested = [['r'], null];
        const generic = (
            <div>
                <b>1</b>
                {null}
                {items.map((i) => <i key={i}>{i}</i>)}
                {nested}
                <Name name="n" />
            </div>
        );
        const precompiled = jsxTemplate(
            ['<div><b>1</b>', '', '', '', '</div>'],
            [null, items.map((i) => jsx('i', { children: i }, i)), nested, jsx(Name, { name: 'n' })]
        );
        await expectSame(generic, precompiled);
    });

    it('an only child renders as jsx() renders an element\'s children prop', async () => {
        const items = ['p', 'q'];
        const none: JSXElement[] | undefined = undefined;
        await expectSame(<ul>{items.map((i) => <li key={i}>{i}</li>)}</ul>,
            jsxTemplate(['<ul>', '</ul>'], [jsxSoleChild(items.map((i) => jsx('li', { children: i }, i)))]));
        await expectSame(<ul>{none}</ul>, jsxTemplate(['<ul>', '</ul>'], [jsxSoleChild(none)]));
        await expectSame(<p>{null}</p>, jsxTemplateString(`<p>${jsxSoleEmpty}</p>`));
        await expectSame(<p>{true}</p>, jsxTemplateString('<p></p>'));
    });

    it('a child with a slot attribute stays a jsx() vnode: its component routes it by props.slot', async () => {
        const Named = component((ctx) => () => (
            <section><header>{(ctx.slots as any).head?.()}</header>{ctx.slots.default?.()}</section>
        ));
        const html = await renderToString(<Named><b slot="head">h</b><p>body</p></Named>);
        expect(html).toBe('<section><header><b slot="head">h</b></header><p>body</p></section><!--$c:1-->');
        // Written as a template, the child has no props.slot left and lands in the default slot.
        const templated = await renderToString(jsx(Named, {
            children: [jsxTemplateString('<b slot="head">h</b>'), jsx('p', { children: 'body' })]
        }));
        expect(templated).not.toBe(html);
    });

    it('a template inside a component and a component inside a template (generator walk)', async () => {
        const Wrap = component(() => () => jsxTemplate(['<article>', '</article>'], [jsx(Box, { children: jsxTemplateString('<em>hi</em>') })]));
        const html = await renderToString(jsx(Wrap, {}));
        const want = await renderToString(jsx(component(() => () => <article><Box><em>hi</em></Box></article>), {}));
        expect(html).toBe(want);
        expect(html).toBe('<article><section><em>hi</em></section><!--$c:2--></article><!--$c:1-->');
    });

    it('jsxAttr writes what the renderer writes for each prop', () => {
        expect(jsxAttr('className', 'a"b')).toBe(' class="a&quot;b"');
        expect(jsxAttr('id', 5)).toBe(' id="5"');
        expect(jsxAttr('disabled', true)).toBe(' disabled');
        expect(jsxAttr('disabled', false)).toBe('');
        expect(jsxAttr('title', null)).toBe('');
        expect(jsxAttr('title', undefined)).toBe('');
        expect(jsxAttr('onClick', () => 1)).toBe('');
        expect(jsxAttr('use:show', true)).toBe('');
        expect(jsxAttr('client:load', true)).toBe('');
        expect(jsxAttr('style', 'a:b')).toBe(' style="a:b"');
        expect(jsxAttr('title', "it's")).toBe(' title="it&#39;s"');
    });

    it('jsxEscape writes text and placeholders', () => {
        expect(jsxEscape('<a & "b">')).toBe('&lt;a &amp; &quot;b&quot;&gt;');
        expect(jsxEscape(1.5)).toBe('1.5');
        expect(jsxEscape(null)).toBe('<!---->');
        expect(jsxEscape(undefined)).toBe('<!---->');
        expect(jsxEscape(true)).toBe('<!---->');
        expect(jsxEscapeString("'")).toBe('&#39;');
    });

    it('a template is a vnode the browser renderer refuses', () => {
        const t = jsxTemplateString('<b>x</b>');
        expect((t as any).type).toBe(Template);
        const root = document.createElement('div');
        expect(() => render(t, root)).toThrow('can only be rendered on the server');
    });
});
