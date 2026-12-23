/**
 * The islands and resume packs' Velt entries (`src/velt.ts`, the `"velt"`
 * export condition) load the packs' server half only: nothing in their import
 * closure, type imports included, comes from a client half
 * (`@sigx/server-renderer/client`, or its root entry, which re-exports it;
 * a pack's `client/` directory). A Velt build
 * compiles every module it reaches, so one such import brings the browser
 * runtime into a server build.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const packages = resolve(fileURLToPath(import.meta.url), '..', '..', '..');

/** Every import and re-export specifier of `file`, type-only ones included. */
function specifiers(file: string): string[] {
    const source = readFileSync(file, 'utf-8');
    const out: string[] = [];
    const re = /(?:^|\n)\s*(?:import|export)\s[^;'"]*?from\s*['"]([^'"]+)['"]|(?:^|\n)\s*import\s*['"]([^'"]+)['"]/g;
    for (const m of source.matchAll(re)) out.push((m[1] ?? m[2])!);
    return out;
}

/** A relative specifier as a file (`.ts`, `.tsx` or `/index.ts`). */
function resolveRelative(from: string, spec: string): string {
    const base = join(dirname(from), spec);
    for (const candidate of [base, base + '.ts', base + '.tsx', join(base, 'index.ts')]) {
        if (existsSync(candidate) && candidate.match(/\.tsx?$/)) return candidate;
    }
    throw new Error(`unresolved ${spec} from ${from}`);
}

/** The client-half modules `entry`'s import closure reaches, within the pack. */
function clientImports(entry: string): string[] {
    const seen = new Set<string>();
    const offenders: string[] = [];
    const stack = [entry];
    while (stack.length > 0) {
        const file = stack.pop()!;
        if (seen.has(file)) continue;
        seen.add(file);
        for (const spec of specifiers(file)) {
            if (spec.startsWith('.')) {
                const target = resolveRelative(file, spec);
                if (target.includes('/client/') || target.includes('\\client\\')) {
                    offenders.push(`${file} -> ${spec}`);
                } else {
                    stack.push(target);
                }
            } else if (spec.includes('/client') || spec === '@sigx/server-renderer') {
                offenders.push(`${file} -> ${spec}`);
            }
        }
    }
    return offenders.map((o) => o.replace(packages, ''));
}

describe('the packs’ Velt entries load no client half', () => {
    for (const pack of ['ssr-islands', 'resume']) {
        it(pack, () => {
            const pkg = JSON.parse(readFileSync(join(packages, pack, 'package.json'), 'utf-8'));
            expect(pkg.exports['.'].velt).toBe('./src/velt.ts');
            expect(clientImports(join(packages, pack, 'src', 'velt.ts'))).toEqual([]);
        });
    }
});
