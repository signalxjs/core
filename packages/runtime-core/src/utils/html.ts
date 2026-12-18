/**
 * HTML text and attribute serialization shared by the server renderer
 * (`@sigx/server-renderer`) and the JSX runtime's SSR precompile exports
 * (`jsxEscape`, `jsxAttr`): one definition, so precompiled markup and walked
 * vnodes render the same bytes.
 */
import { isModel } from '../model.js';

const escapeRE = /[&<>"']/;

/** Escapes `& < > " '` (as `&amp; &lt; &gt; &quot; &#39;`). */
export function escapeHtml(s: string): string {
    // Fast path: most strings contain nothing to escape — return the input
    // without allocating.
    const match = escapeRE.exec(s);
    if (!match) return s;

    let html = '';
    let lastIndex = 0;
    let escaped: string;
    for (let i = match.index; i < s.length; i++) {
        switch (s.charCodeAt(i)) {
            case 38: escaped = '&amp;'; break;
            case 60: escaped = '&lt;'; break;
            case 62: escaped = '&gt;'; break;
            case 34: escaped = '&quot;'; break;
            case 39: escaped = '&#39;'; break;
            default: continue;
        }
        if (lastIndex !== i) html += s.slice(lastIndex, i);
        html += escaped;
        lastIndex = i + 1;
    }
    return lastIndex === s.length ? html : html + s.slice(lastIndex);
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
