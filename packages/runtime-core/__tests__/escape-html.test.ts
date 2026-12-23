/**
 * `#escape-html` (package.json `imports`): Node resolves the portable escaper,
 * and the `velt` entry names Velt's native one. Velt builds are checked in the
 * Velt repository; here, the map and the Node behavior.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { escapeHtml } from '../src/internals';
import { escapeHtml as portable } from '#escape-html';

const root = resolve(__dirname, '..');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));

describe('#escape-html', () => {
    it('resolves to the portable escaper on Node, and /internals escapes through it', () => {
        const portableSource = readFileSync(resolve(root, pkg.imports['#escape-html'].default), 'utf8');
        expect(portableSource).toContain('const escapeRE');
        for (const s of [`a&b<c>d"e'f`, 'plain', '', '<<', `x'`]) expect(escapeHtml(s)).toBe(portable(s));
    });

    it('is not re-exported, which would put the specifier into the emitted .d.ts', () => {
        const html = readFileSync(resolve(root, 'src/utils/html.ts'), 'utf8');
        expect(html).toContain("import { escapeHtml as escape } from '#escape-html';");
        expect(html).toMatch(/export function escapeHtml\(s: string\): string/);
    });

    it('escapes & < > " \' as sigx always has', () => {
        expect(escapeHtml(`a&b<c>d"e'f`)).toBe('a&amp;b&lt;c&gt;d&quot;e&#39;f');
        expect(escapeHtml('plain — text ©')).toBe('plain — text ©');
        expect(escapeHtml('')).toBe('');
    });

    it('maps velt first to a file that re-exports velt/text, and default to the portable file', () => {
        const entry = pkg.imports['#escape-html'];
        expect(Object.keys(entry)).toEqual(['velt', 'default']);
        expect(existsSync(resolve(root, entry.default))).toBe(true);
        const velt = readFileSync(resolve(root, entry.velt), 'utf8');
        expect(velt).toMatch(/export \{ escapeHtml \} from 'velt\/text';/);
    });
});
