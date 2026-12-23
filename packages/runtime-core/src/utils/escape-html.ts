/**
 * HTML escaping of text and attribute values for the server renderer:
 * `& < > " '` as `&amp; &lt; &gt; &quot; &#39;`.
 *
 * Imported as `#escape-html` (package.json `imports`): Node, Vite and tsc use
 * this file; a Velt build uses `escape-html.velt.ts`, which writes the same
 * bytes with Velt's native escaper.
 */

const escapeRE = /[&<>"']/;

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
