/**
 * Runaway-flush guards (issue #111; production: #775).
 *
 * A render that writes reactive state a render depends on (directly, or
 * via a store action called during render) re-queues work forever; the
 * flush is synchronous, so the page used to freeze solid with zero
 * feedback. In dev builds the scheduler now bounds the flush and throws
 * an actionable error instead. Two loop shapes, two guards:
 *
 * - ping-pong: a fixed set of jobs re-queue each other → per-job counter
 * - fresh mounts: every iteration queues NEW jobs → total flush length
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render } from '@sigx/runtime-dom';
import { component, jsx } from '@sigx/runtime-core';
import { signal, effect, untrack } from '@sigx/reactivity';
import { queueJob, flushJobs, nextJobId } from '../src/scheduler';
import type { SchedulerJob } from '../src/scheduler';

describe('dev-mode runaway flush guards (issue #111)', () => {
    describe('scheduler', () => {
        it('throws when one job is re-queued past the per-job limit (ping-pong shape)', () => {
            // Two jobs that re-queue each other forever — the shape produced
            // by two renders each writing a signal the other depends on.
            // Neither job is ever "new", so only the per-job counter sees it.
            let a!: SchedulerJob;
            let b!: SchedulerJob;
            a = Object.assign(() => queueJob(b), { id: nextJobId() });
            b = Object.assign(() => queueJob(a), { id: nextJobId() });

            queueJob(a);
            expect(() => flushJobs()).toThrow(
                /Unbounded render flush: render job \d+ was re-queued more than \d+ times/
            );
        });

        it('throws when fresh jobs keep the flush from draining (fresh-mount shape)', () => {
            // Every job queues a brand-new job with a new id — the shape
            // produced by a loop that remounts descendants on each iteration.
            // No job is ever re-queued, so only the flush total sees it.
            let spawned = 0;
            const makeJob = (): SchedulerJob =>
                Object.assign(
                    () => {
                        // Safety cap so a broken guard fails the test instead
                        // of hanging it.
                        if (++spawned < 20000) queueJob(makeJob());
                    },
                    { id: nextJobId() }
                );

            queueJob(makeJob());
            expect(() => flushJobs()).toThrow(
                /Unbounded render flush: a single flush executed more than \d+ render jobs/
            );
        });

        it('throws when new effects that each owe themselves a re-run keep creating the next', () => {
            // An own re-run isn't counted for a job that existed before the
            // flush. These are new, so nothing else bounds them.
            const CAP = 30000;
            let made = 0;
            const spawn = () => {
                made++;
                let run: (() => void) | undefined;
                const own = signal(0);
                const job: SchedulerJob = Object.assign(() => run!(), { id: nextJobId() });
                effect(() => {
                    if (own.value === 0) own.value = 1;
                    else if (made < CAP) untrack(spawn);
                }, { scheduler: (r) => { run = r; queueJob(job); } });
            };
            queueJob(Object.assign(spawn, { id: nextJobId() }));
            expect(() => flushJobs()).toThrow(/Unbounded render flush: a single flush executed/);
            expect(made).toBeLessThan(CAP);
        });

        it('recovers after a guard trip: the next flush runs normally', () => {
            let a!: SchedulerJob;
            let b!: SchedulerJob;
            a = Object.assign(() => queueJob(b), { id: nextJobId() });
            b = Object.assign(() => queueJob(a), { id: nextJobId() });
            queueJob(a);
            expect(() => flushJobs()).toThrow(/Unbounded render flush/);

            let ran = false;
            queueJob(Object.assign(() => { ran = true; }, { id: nextJobId() }));
            flushJobs();
            expect(ran).toBe(true);
        });
    });

    describe('component level', () => {
        let container: HTMLElement;

        beforeEach(() => {
            container = document.createElement('div');
            document.body.appendChild(container);
            // The unhandled render error is reported via console.error on its
            // way out — silence it, the throw itself is what we assert on.
            vi.spyOn(console, 'error').mockImplementation(() => {});
        });

        afterEach(() => {
            vi.restoreAllMocks();
        });

        it('two renders writing each other\'s deps throw the dev error instead of freezing', () => {
            const go = signal(false);
            const a = signal(0);
            const b = signal(0);
            let n = 0;

            // Once `go` flips, A's render writes B's dep and vice versa —
            // the exact self-retriggering shape diagnosed in production
            // (store actions called inside render closures).
            const A = component(() => () => {
                if (go.value && a.value >= 0) b.value = ++n;
                return jsx('i', {});
            });
            const B = component(() => () => {
                if (go.value && b.value >= 0) a.value = ++n;
                return jsx('i', {});
            });
            const Parent = component(() => () =>
                jsx('div', { children: [jsx(A, {}), jsx(B, {})] }));

            render(jsx(Parent, {}), container);

            // One signal write used to wedge the main thread forever.
            expect(() => { go.value = true; }).toThrow(/Unbounded render flush/);
        });
    });
});

/**
 * Production bounds the same two shapes without throwing (#775): the loop
 * stops, everything else in the queue still renders, one console.error.
 * Every loop here has a safety cap, so a missing bound fails an assertion
 * instead of hanging the runner.
 */
describe('a render loop started from inside a scheduler that runs its job at once', () => {
    afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

    /** Two renders that trigger each other; `start` begins the loop. */
    const loop = () => {
        const go = signal(0), a = signal(0), b = signal(0);
        const count = { renders: 0 };
        const CAP = 20000;
        let n = 0;
        const A = component(() => () => {
            if (go.value && a.value >= 0 && ++count.renders < CAP) b.value = ++n;
            return jsx('i', {});
        });
        const B = component(() => () => {
            if (go.value && b.value >= 0 && ++count.renders < CAP) a.value = ++n;
            return jsx('i', {});
        });
        render(jsx('div', { children: [jsx(A, {}), jsx(B, {})] }), document.createElement('div'));
        // Owes itself a re-run, and that re-run starts the loop.
        const start = () => {
            const own = signal(0);
            effect(() => {
                if (own.value === 0) own.value = 1;
                else untrack(() => { go.value = 1; });
            }, { scheduler: (run) => run() });
        };
        return { start, count, CAP };
    };

    it('dev: throws', () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const { start } = loop();
        expect(start).toThrow(/Unbounded render flush/);
    });

    it('production: stops', () => {
        vi.stubEnv('NODE_ENV', 'production');
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { start, count } = loop();
        start();
        expect(count.renders).toBeLessThan(400);
        expect(error).toHaveBeenCalledTimes(1);
    });
});

describe('production runaway flush bounds (issue #775)', () => {
    let error: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        vi.stubEnv('NODE_ENV', 'production');
        error = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
    });

    const job = (fn: () => void): SchedulerJob => Object.assign(fn, { id: nextJobId() });

    it('stops two renders writing each other\'s deps, and renders the rest of the queue', () => {
        const container = document.createElement('div');
        const go = signal(0);
        const a = signal(0);
        const b = signal(0);
        const CAP = 5000;
        let renders = 0;
        let n = 0;
        const A = component(() => () => {
            if (go.value && a.value >= 0 && ++renders < CAP) b.value = ++n;
            return jsx('i', {});
        });
        const B = component(() => () => {
            if (go.value && b.value >= 0 && ++renders < CAP) a.value = ++n;
            return jsx('i', {});
        });
        // Mounted last, so it sits behind the loop in the queue.
        const Bystander = component(() => () => jsx('b', { children: String(go.value) }));
        render(jsx('div', { children: [jsx(A, {}), jsx(B, {}), jsx(Bystander, {})] }), container);

        go.value = 1;
        expect(renders).toBeLessThan(400);
        expect(container.querySelector('b')!.textContent).toBe('1');
        expect(error).toHaveBeenCalledTimes(1);

        // Not wedged: the next write renders everything again, bounded again.
        const before = renders;
        go.value = 2;
        expect(renders).toBeGreaterThan(before);
        expect(renders - before).toBeLessThan(400);
        expect(container.querySelector('b')!.textContent).toBe('2');
        expect(error).toHaveBeenCalledTimes(2);
    });

    it('stops a flush that keeps queueing fresh jobs', () => {
        const CAP = 150000;
        let ran = 0;
        const fresh = (): SchedulerJob => job(() => {
            if (++ran < CAP) queueJob(fresh());
        });
        queueJob(fresh());
        flushJobs();
        expect(ran).toBeLessThan(CAP);
        expect(error).toHaveBeenCalledTimes(1);

        let after = false;
        queueJob(job(() => { after = true; }));
        flushJobs();
        expect(after).toBe(true);
    });

    it('does not cut off one write that queues more jobs than the fresh-job bound', () => {
        const N = 120000;
        let ran = 0;
        for (let i = 0; i < N; i++) queueJob(job(() => { ran++; }));
        flushJobs();
        expect(ran).toBe(N);
        expect(error).not.toHaveBeenCalled();
    });

    it('does not cut off one update that re-renders more components than the fresh-job bound', () => {
        // The parent's job queues its children DURING the flush. Over twice the
        // bound: old jobs must not count past the first 100,000 either.
        const N = 220000;
        let ran = 0;
        const children = Array.from({ length: N }, () => job(() => { ran++; }));
        const parent = job(() => { for (const c of children) queueJob(c); });
        parent.id = -1;
        queueJob(parent);
        flushJobs();
        expect(ran).toBe(N);
        expect(error).not.toHaveBeenCalled();
    });

    it('counts only the new jobs of a flush that also re-runs many old ones', () => {
        const FRESH = 100000;
        const old = Array.from({ length: 60000 }, () => job(() => {}));
        let fresh = 0;
        const next = (): SchedulerJob => job(() => {
            if (++fresh < FRESH + 50000) queueJob(next());
        });
        const parent = job(() => {
            for (const o of old) queueJob(o);
            queueJob(next());
        });
        parent.id = -1;
        queueJob(parent);
        flushJobs();
        expect(fresh).toBe(FRESH);
        expect(error).toHaveBeenCalledTimes(1);
    });

    it('does not cut off a long cascade whose renders each run a few times', () => {
        const container = document.createElement('div');
        const LENGTH = 2000;
        const ROUNDS = 5;
        const cells = Array.from({ length: LENGTH }, () => signal(0));
        // Each render writes the next one's dep; the last starts another round.
        const Link = component<{ i: number }>(({ props }) => () => {
            const v = cells[props.i].value;
            if (props.i + 1 < LENGTH) cells[props.i + 1].value = v;
            else if (v > 0 && v < ROUNDS) cells[0].value = v + 1;
            return jsx('i', { children: String(v) });
        });
        render(jsx('div', { children: cells.map((_, i) => jsx(Link, { i })) }), container);

        cells[0].value = 1;
        expect(cells.every((c) => c.value === ROUNDS)).toBe(true);
        expect(container.textContent).toBe(String(ROUNDS).repeat(LENGTH));
        expect(error).not.toHaveBeenCalled();
    });
});
