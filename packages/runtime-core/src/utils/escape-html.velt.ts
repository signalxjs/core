/**
 * `#escape-html` in a Velt build (package.json `imports`, condition `velt`):
 * Velt's native escaper, which writes the same bytes as `escape-html.ts`
 * (`& < > " '` as `&amp; &lt; &gt; &quot; &#39;`). Node, Vite and tsc never
 * load this file.
 */
export { escapeHtml } from 'velt/text';
