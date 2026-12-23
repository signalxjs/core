/**
 * The render queue (`packages/runtime-core/src/scheduler.ts`) — where every
 * component update goes, and which no other suite reaches: the SSR benches
 * render to a string without it, and the reactivity suite uses plain effects.
 * The production bound added for #775 had to be measured by hand.
 *
 * Two rows, because one cannot do both jobs:
 *
 * - `parent re-render, 1000 children` is the cost an app pays: a parent
 *   renders, every child's prop changed, so 1000 renders are queued during the
 *   flush and run in it. Queueing is only a few percent of it, so it
 *   barely notices a slower queue.
 * - `queue 5000 empty jobs during a flush` is the queue alone. A few
 *   nanoseconds per job show here; read them against the row above before
 *   calling them a regression.
 *
 * The renderer's host operations do nothing, so no DOM is measured.
 */
import { component, jsx, signal, type JSXChild } from 'sigx';
import { createRenderer, flushJobs, nextJobId, queueJob } from 'sigx/internals';
import { assert, type MicroBench, type MicroSuite } from './types.ts';

const CHILDREN = 1000;
const JOBS = 5000;

type HostNode = Record<string, never>;

function parentRerender(): MicroBench {
    const noop = (): void => {};
    const node = (): HostNode => ({});
    const { render } = createRenderer<HostNode, HostNode>({
        insert: noop,
        remove: noop,
        patchProp: noop,
        createElement: node,
        createText: node,
        createComment: node,
        setText: noop,
        setElementText: noop,
        parentNode: () => null,
        nextSibling: () => null
    });

    const tick = signal({ n: 0 });
    let parentRuns = 0;
    let childRuns = 0;
    let lastValue = -1;
    const Child = component<{ value: number }>(({ props }) => () => {
        childRuns++;
        lastValue = props.value;
        return jsx('i', { title: props.value });
    });
    const Parent = component(() => () => {
        parentRuns++;
        const children: JSXChild[] = [];
        for (let i = 0; i < CHILDREN; i++) children.push(jsx(Child, { value: tick.n + i, key: i }));
        return jsx('div', { children });
    });
    render(jsx(Parent, {}), node());

    return {
        suite: 'renderqueue',
        name: `parent re-render, ${CHILDREN} children`,
        quick: true,
        check: () => {
            parentRuns = childRuns = 0;
            tick.n++;
            assert(parentRuns === 1, `the parent rendered ${parentRuns} times, expected 1`);
            assert(childRuns === CHILDREN, `${childRuns} child renders, expected exactly ${CHILDREN}`);
            assert(lastValue === tick.n + CHILDREN - 1, `the last child rendered ${lastValue}, not its new prop`);
        },
        run: () => { tick.n++; }
    };
}

function queueDuringFlush(): MicroBench {
    let ran = 0;
    // The root's id is the lowest, as an ancestor's is.
    const root = Object.assign(() => {
        for (const job of jobs) queueJob(job);
    }, { id: nextJobId() });
    const jobs = Array.from({ length: JOBS }, () => Object.assign(() => { ran++; }, { id: nextJobId() }));
    const run = (): void => {
        queueJob(root);
        flushJobs();
    };
    return {
        suite: 'renderqueue',
        name: `queue ${JOBS} empty jobs during a flush`,
        quick: true,
        check: () => {
            ran = 0;
            run();
            assert(ran === JOBS, `${ran} jobs ran, expected exactly ${JOBS}`);
        },
        run
    };
}

export const renderQueueSuite: MicroSuite = {
    name: 'renderqueue',
    benches(): MicroBench[] {
        return [parentRerender(), queueDuringFlush()];
    }
};
