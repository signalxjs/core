/**
 * `normalizeChild` (`packages/runtime-core/src/jsx-runtime.ts`) on plain
 * children. Every element with several children runs it once per child, so a
 * change to any of its branches can cost all of them (#802). No DOM and no
 * renderer: in the rows that have them, this function is too small a share to
 * show a change of a few percent.
 *
 * Batch-sized (x100): one element with 1,000 children takes microseconds.
 */
import { jsx, type JSXChild } from 'sigx';
import { assert, type MicroBench, type MicroSuite } from './types.ts';

const CHILDREN = 1000;
const BATCH = 100;

type Node = { type: unknown; text?: string };

function plainChildren(): MicroBench {
    // 800 elements, 150 strings and 50 nulls, spread evenly.
    const children: JSXChild[] = Array.from({ length: CHILDREN }, (_, i) =>
        i % 20 === 19 ? null : i % 20 % 6 === 5 ? `text ${i}` : jsx('i', { children: 'x' }));
    const run = (): { children: Node[] } => {
        let last: unknown;
        for (let i = 0; i < BATCH; i++) last = jsx('div', { children });
        return last as { children: Node[] };
    };
    return {
        suite: 'normalize',
        name: `normalize ${CHILDREN} plain children x${BATCH}`,
        quick: true,
        check: () => {
            const out = run().children;
            const count = (test: (node: Node) => boolean): number => out.filter(test).length;
            assert(out.length === CHILDREN, `${out.length} children, expected ${CHILDREN}`);
            assert(count((n) => n.type === 'i') === 800, 'expected 800 elements');
            assert(count((n) => n.text !== undefined) === 150, 'expected 150 texts');
        },
        run
    };
}

export const normalizeSuite: MicroSuite = {
    name: 'normalize',
    benches: () => [plainChildren()]
};
