import { describe, expect, it } from 'vitest';
import { waitForVersions } from '../registry-check.js';

const wave = ['a', 'b', 'c'].map((name) => ({ name, version: '1.1.1' }));

/** A registry on a fake clock: each package shows its new version after `at` ms. */
function registry(at) {
    let time = 0;
    const reads = [];
    return {
        reads,
        read: (name) => {
            reads.push(name);
            return time >= at[name] ? '1.1.1' : '1.1.0';
        },
        clock: { now: () => time, sleep: async (ms) => { time += ms; } },
        elapsed: () => time
    };
}

describe('waitForVersions', () => {
    it('ends at once when every package is there', async () => {
        const npm = registry({ a: 0, b: 0, c: 0 });
        expect(await waitForVersions(wave, npm.read, npm.clock)).toEqual([]);
        expect(npm.elapsed()).toBe(0);
        expect(npm.reads).toEqual(['a', 'b', 'c']);
    });

    it('waits minutes for a late package and reads only what is missing', async () => {
        const npm = registry({ a: 0, b: 5 * 60_000, c: 20_000 });
        const seen = [];
        const missing = await waitForVersions(wave, npm.read, {
            ...npm.clock, onVisible: (pkg, ms) => seen.push([pkg.name, ms])
        });
        expect(missing).toEqual([]);
        expect(seen).toEqual([['a', 0], ['c', 30_000], ['b', 300_000]]);
        expect(npm.reads.filter((name) => name === 'a')).toHaveLength(1);
    });

    it('reads once more at the end of the budget, then names what is missing', async () => {
        const npm = registry({ a: 0, b: Infinity, c: 100_000 });
        const missing = await waitForVersions(wave, npm.read, {
            ...npm.clock, budgetMs: 100_000, delayMs: 30_000
        });
        expect(missing).toEqual([{ name: 'b', expected: '1.1.1', actual: '1.1.0' }]);
        expect(npm.elapsed()).toBe(100_000);
    });

    it('reports a package the registry does not know', async () => {
        const npm = registry({ a: 0, b: 0, c: 0 });
        const read = (name) => (name === 'c' ? null : npm.read(name));
        expect(await waitForVersions(wave, read, { ...npm.clock, budgetMs: 1000 }))
            .toEqual([{ name: 'c', expected: '1.1.1', actual: null }]);
    });
});
