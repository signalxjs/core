/**
 * HTML text and attribute serialization shared by the server renderer
 * (`@sigx/server-renderer`) and the JSX runtime's SSR precompile exports
 * (`jsxEscape`, `jsxAttr`): one definition, so precompiled markup and walked
 * vnodes render the same bytes.
 */
import { isModel } from '../model.js';
// `escape-html.ts`, or in a Velt build `escape-html.velt.ts` (package.json `imports`).
import { escapeHtml as escape } from '#escape-html';

/**
 * Escapes `& < > " '` (as `&amp; &lt; &gt; &quot; &#39;`).
 *
 * A function of its own, not a re-export of `#escape-html`: a re-export would
 * put that specifier into the emitted `.d.ts`, and a consumer's TypeScript
 * would follow it into this package's source.
 */
export function escapeHtml(s: string): string {
    return escape(s);
}

/**
 * Cache for camelCase → kebab-case conversions (same properties repeat across
 * elements). Null prototype: a plain literal would resolve inherited keys like
 * 'constructor' through Object.prototype.
 */
const kebabCache: Record<string, string> = Object.create(null);

/** camelCase → kebab-case for CSS property names (`--custom` names as they are). */
export function camelToKebab(str: string): string {
    // CSS custom properties (--foo) are already kebab-case
    if (str.startsWith('--')) return str;
    return kebabCache[str] ||= str.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
}

/**
 * Serialize a style object to a CSS string.
 *
 * Uses for...in + string concat (avoids Object.entries/map/join allocations)
 * and cached kebab-case conversion.
 */
export function stringifyStyle(style: Record<string, any>): string {
    let ret = '';
    for (const key in style) {
        const value = style[key];
        if (value != null && value !== '') {
            ret += `${camelToKebab(key)}:${value};`;
        }
    }
    return ret;
}

/**
 * One host-element attribute as the server writes it: ` name="value"`,
 * ` name` for `true`, or nothing.
 *
 * Nothing for `children`, `key`, `ref`, `client:*` and `use:*` directives,
 * `modelModifiers`, a two-way `Model`, event listeners (`on*`), and nullish or
 * `false` values (matching the client, where patchProp clears them). `style`
 * objects are serialized as CSS, and `className` is written as `class`.
 */
export function renderAttr(key: string, value: any): string {
    if (key === 'children' || key === 'key' || key === 'ref') return '';
    if (key.startsWith('client:')) return ''; // Skip client directives
    if (key.startsWith('use:')) return ''; // Skip element directives
    // Configures the model directive; never rendered. The client has
    // skipped this since forever (patchProp) — the server did not, so a
    // props spread carrying it emitted modelModifiers="[object Object]"
    // on the server and nothing on the client.
    if (key === 'modelModifiers') return '';
    // A two-way Model reaches props under its own name and would
    // stringify to "[object Object]". Skipped on the client too.
    if (isModel(value)) return '';
    // Nullish/false values omit the attribute entirely — matching the
    // client, where patchProp clears the style and removeAttribute-like
    // semantics apply. Without this, an unset pass-through prop like
    // style={props.style} stringified to style="undefined" (#98).
    if (value == null || value === false) return '';

    if (key === 'style') {
        const styleString = typeof value === 'object'
            ? stringifyStyle(value)
            : String(value);
        return ` style="${escapeHtml(styleString)}"`;
    }
    if (key === 'className') {
        return ` class="${escapeHtml(typeof value === 'string' ? value : String(value))}"`;
    }
    // Skip event listeners on server
    if (key.startsWith('on')) return '';
    if (value === true) return ` ${key}`;
    return ` ${key}="${escapeHtml(typeof value === 'string' ? value : String(value))}"`;
}
