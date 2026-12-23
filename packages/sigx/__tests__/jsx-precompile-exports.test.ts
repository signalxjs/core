/**
 * A precompiling compiler looks its calls up on the JSX runtime. When one of
 * them is missing it falls back to `jsx()` without an error, so the full set
 * is pinned here for both runtimes.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as sigxRuntime from 'sigx/jsx-runtime';
import * as coreRuntime from '@sigx/runtime-core/jsx-runtime';

const FUNCTIONS = ['jsxTemplate', 'jsxTemplateString', 'jsxEscape', 'jsxEscapeString', 'jsxAttr', 'jsxSoleChild'];
const STRINGS = ['jsxTextSeparator', 'jsxSoleEmpty', 'jsxVoidElements', 'jsxRuntimeAttributes'];

describe.each([
    ['sigx/jsx-runtime', sigxRuntime as Record<string, unknown>, 'sigx'],
    ['@sigx/runtime-core/jsx-runtime', coreRuntime as Record<string, unknown>, 'runtime-core']
])('%s', (_name, runtime, dir) => {
    it.each(FUNCTIONS)('exports the function %s', (name) => {
        expect(typeof runtime[name]).toBe('function');
    });

    it.each(STRINGS)('exports the constant %s', (name) => {
        expect(typeof runtime[name]).toBe('string');
    });

    it('publishes the main entry as its JSX runtimes', () => {
        // The tests above run against source; this ties the published
        // subpaths to the bundle of that source.
        const { exports } = JSON.parse(readFileSync(resolve(__dirname, '../..', dir, 'package.json'), 'utf8'));
        expect(exports['./jsx-runtime']).toEqual(exports['.']);
        expect(exports['./jsx-dev-runtime']).toEqual(exports['.']);
    });
});
