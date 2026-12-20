/**
 * SSR precompile exports of the JSX runtime.
 *
 * A compiler may write the static markup of a server build's JSX as HTML
 * strings instead of one `jsx()` call per element: Deno's precompile
 * transform does, and Velt does for runtimes that export these. Each maximal
 * tree of host elements becomes `jsxTemplate(strings, slots)`; static tags,
 * attributes and text are in the strings, dynamic text is `jsxEscape(v)`,
 * dynamic attributes `jsxAttr(name, v)`, and components, fragments and other
 * children are the slots between the strings. The result is a `Template`
 * vnode, which the server renderer writes as it is (`render-core.ts`).
 *
 * A TypeScript or browser build never calls these: `"jsx": "react-jsx"`
 * compiles to `jsx()`/`jsxs()`. Every export here renders exactly what the
 * server renderer writes for the same `jsx()` tree:
 * - text and attributes through the renderer's own `escapeHtml`/`renderAttr`;
 * - `<!--t-->` between adjacent text nodes (`jsxTextSeparator`): the
 *   compiler writes it inside a string, the renderer at a string's edges;
 * - `true`/`false`/`null`/`undefined` children as `<!---->`, except as an
 *   element's only child, which renders nothing (`jsxSoleEmpty`,
 *   `jsxSoleChild`).
 */
import {
    EMPTY_CHILDREN,
    EMPTY_PROPS,
    Fragment,
    normalizeChild,
    normalizeChildren,
    Template,
    type VNode,
} from './jsx-runtime.js';
import { escapeHtml, renderAttr } from './utils/html.js';
import { VNODE } from './vnode-brand.js';

/** What a precompiled template writes as text (`jsxEscape`). */
export type JSXText = string | number | boolean | null | undefined;

/** Written between two adjacent text nodes, which the HTML parser would merge. */
export const jsxTextSeparator = '<!--t-->';

/** What an element's only child renders as when it is `true`, `false` or `null`. */
export const jsxSoleEmpty = '';

/** Host elements written without an end tag. */
export const jsxVoidElements = 'area base br col embed hr img input link meta param source track wbr';

/**
 * Attributes that need the runtime (a `ref`, a two-way model, `use:` and
 * `client:` directives, and `slot`: a component routes a child to a named
 * slot by its `props.slot` (`namedSlotFor`), which a template does not
 * carry); an element with one is not precompiled and goes through `jsx()`.
 * A name ending in `:` is a prefix.
 */
export const jsxRuntimeAttributes = 'ref model model: modelModifiers use: client: slot';

/**
 * Markup with child vnodes between its strings: `strings.length === slots.length + 1`.
 * The slots are `any`: a compiler passes each child as it is written (a vnode
 * array, a component, `null`), as it passes an element's `children` prop.
 */
export function jsxTemplate(strings: string[], slots: any[]): VNode {
    return {
        type: Template,
        props: EMPTY_PROPS,
        key: null,
        children: slots.map(normalizeChild),
        dom: null,
        strings,
        [VNODE]: true
    } as VNode;
}

/** Markup without slots. */
export function jsxTemplateString(html: string): VNode {
    return {
        type: Template,
        props: EMPTY_PROPS,
        key: null,
        children: EMPTY_CHILDREN,
        dom: null,
        strings: [html],
        [VNODE]: true
    } as VNode;
}

/** A text child: escaped text, or `<!---->` for `true`, `false`, `null` and `undefined`. */
export function jsxEscape(value: JSXText): string {
    if (value == null || value === true || value === false) return '<!---->';
    return escapeHtml(typeof value === 'string' ? value : String(value));
}

/** A string text child, escaped. */
export function jsxEscapeString(value: string): string {
    return escapeHtml(value);
}

/** One attribute: ` name="value"`, ` name`, or nothing (`renderAttr`). */
export function jsxAttr(name: string, value: any): string {
    return renderAttr(name, value);
}

/**
 * An element's only child that is not text: rendered as `jsx()` renders an
 * element's `children` prop (`true`, `false`, `null` and `undefined` as
 * nothing, an array as its items).
 */
export function jsxSoleChild(value: any): VNode {
    return {
        type: Fragment,
        props: EMPTY_PROPS,
        key: null,
        children: normalizeChildren(value),
        dom: null,
        [VNODE]: true
    } as VNode;
}
