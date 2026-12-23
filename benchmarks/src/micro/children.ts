/**
 * `computed` children beside siblings (`normalizeChild` in
 * `packages/runtime-core/src/jsx-runtime.ts`): the branch that unwraps one, for
 * a single value and for a list. No other bench has a `computed` child (#800).
 *
 * Batch-sized (x1k elements per run): one `jsx()` call is far below what can be
 * timed. Each row's floor is the same element with the plain value in place of
 * the `computed`, so the ratio is what the `computed` adds.
 */
import { computed, jsx } from 'sigx';
import { assert, type MicroBench, type MicroSuite } from './types.ts';

const BATCH = 1000;
const LIST = 10;

type Node = { children: { children: unknown[]; text?: string }[] };

function pair(what: string, value: unknown, check: (node: Node) => void): MicroBench[] {
    const first = jsx('b', { children: 'a' });
    const build = (child: unknown) => (): unknown => {
        let last: unknown;
        for (let i = 0; i < BATCH; i++) last = jsx('p', { children: [first, child as never] });
        return last;
    };
    const wrapped = computed(() => value as string);
    const row = (name: string, child: unknown, extra: Partial<MicroBench>): MicroBench => {
        const run = build(child);
        return { suite: 'children', name, check: () => check(run() as Node), run, ...extra };
    };
    const floor = `plain child, ${what} x1k`;
    return [
        row(floor, value, { isFloor: true }),
        row(`computed child, ${what} x1k`, wrapped, { floorOf: floor, quick: true })
    ];
}

export const childrenSuite: MicroSuite = {
    name: 'children',
    benches: () => [
        ...pair('one value', 'text', (node) => {
            assert(node.children.length === 2, `${node.children.length} children, expected 2`);
            assert(node.children[1].text === 'text', 'the computed child is not its text');
        }),
        ...pair(`list of ${LIST}`, Array.from({ length: LIST }, (_, i) => `item ${i}`), (node) => {
            assert(node.children.length === 2, `${node.children.length} children, expected 2`);
            const items = node.children[1].children.length;
            assert(items === LIST, `the list has ${items} items, expected ${LIST}`);
        })
    ]
};
