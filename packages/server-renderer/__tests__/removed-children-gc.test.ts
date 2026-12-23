import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { component, jsx, render, signal } from 'sigx';
import { renderToString } from '../src/server/index';
import { hydrate } from '../src/client/hydrate-core';
// @ts-expect-error plain JavaScript, so that Node 20 can run it on the built packages
import { itemsInMemory } from './removed-children-gc.mjs';

const ONLY_THE_KEPT_ONE = {
    'mounted, in an element': ['c'],
    'hydrated, in an element': ['c'],
    'mounted, in a slot': ['c'],
    'hydrated, in a slot': ['c'],
    'mounted, in a slot of the slots prop': ['c'],
    'hydrated, in a slot of the slots prop': ['c']
};

const script = resolve(import.meta.dirname, 'removed-children-gc.mjs');
const built = existsSync(resolve(import.meta.dirname, '../dist/client/index.prod.js'))
    && existsSync(resolve(import.meta.dirname, '../../sigx/dist/sigx.prod.js'));

describe('removed children are collected (#774, #812)', () => {
    it('sources', async () => {
        expect(await itemsInMemory({ component, signal, jsx, render, renderToString, hydrate })).toEqual(ONLY_THE_KEPT_ONE);
    });

    // CI builds before it tests.
    for (const condition of ['production', 'development']) {
        it.skipIf(!built)(`${condition} build`, () => {
            const out = execFileSync(process.execPath, ['--conditions', condition, script], { encoding: 'utf8' });
            expect(JSON.parse(out)).toEqual(ONLY_THE_KEPT_ONE);
        });
    }
});
