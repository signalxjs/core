/**
 * Render job queue.
 *
 * Component render effects don't run inline on notification — they queue
 * here (deduplicated per component) and drain at the end of each
 * reactivity notification wave via `setFlushHandler`. Jobs run in mount
 * order (`id` = a monotonic uid minted per component): parents always
 * mount before their children and components never re-parent, so id
 * order guarantees parent-before-child. A parent render that writes a
 * child's props therefore merges with the child's own subscription into
 * ONE child render per wave.
 *
 * The flush is fully synchronous — by the time a signal write returns,
 * the DOM is updated, exactly as before this queue existed.
 */

import { setFlushHandler } from '@sigx/reactivity/internals';

export interface SchedulerJob {
    (): void;
    /** Mount-order uid: lower ids (ancestors) flush first. */
    id: number;
    /** Dedup flag: true while sitting in the queue. */
    queued?: boolean;
    /** The flush `requeues` belongs to (see the runaway guards). */
    flush?: number;
    /** How often this job was queued during that flush. */
    requeues?: number;
}

let nextId = 0;

/** Mint a mount-order job id (one per component instance). */
export function nextJobId(): number {
    return nextId++;
}

const queue: SchedulerJob[] = [];
let flushIndex = -1;
let isFlushing = false;
let registered = false;

/**
 * Runaway-flush guards (#111, #775).
 *
 * The flush is synchronous, so a render that (directly or via a store
 * action called during render) writes reactive state a render depends on
 * re-queues work forever and wedges the main thread with zero feedback.
 * Two loop shapes occur in practice and each evades the other's counter,
 * so BOTH guards are needed:
 *
 * - Re-queue loops ("ping-pong"): a fixed set of jobs writing each
 *   other's deps re-queue the same job ids over and over. The per-job
 *   counter catches this early and names the offending job.
 * - Fresh-mount loops: every iteration re-renders an ancestor that
 *   remounts descendants, so each cycle queues NEW jobs with new ids —
 *   no single job is ever re-queued and only the total flush length
 *   gives the loop away.
 *
 * A third shape exists that CANNOT be caught here: loops that re-trigger
 * on microtask cadence (each write lands in its own flush — e.g. a render
 * kicks an async store action that writes after an await). Both counters
 * are per-flush and reset between turns, so such loops never trip them.
 *
 * A render that re-queues ITSELF (it writes state it reads) is not counted
 * per job (`uncountOwnRerun`): reactivity bounds that chain (MAX_OWED_RERUNS)
 * and reports it, in dev and in production. Nor does it count towards dev's
 * flush total. The first re-run a component owes itself, from its mount, does
 * count: new components that each owe one can go on forever.
 *
 * Dev throws, so the loop gets fixed. Production must not hang either, but
 * throwing would abandon the unrelated jobs still in the queue. It refuses
 * the enqueue instead: the loop runs dry, everything already queued still
 * renders, and one console.error per flush reports it. A refused job is not
 * wedged; the next write queues it again.
 *
 * Limits are far above anything a legitimate update produces. Production's
 * are looser than dev's, so it never cuts off a flush that dev lets through.
 * Its flush limit counts only jobs CREATED during the flush: components that
 * existed before are bounded by the per-job limit, however many one update
 * re-renders, so only new ones can keep a loop going. A loop that adds
 * components reaches it after about 1.3 s and 340 MB in Chromium; at 1M it
 * would take 22 s and 3.4 GB.
 */
const MAX_JOB_REQUEUES = 100;
const MAX_FLUSH_JOBS = 10000;
const MAX_JOB_REQUEUES_PROD = 128;
const MAX_FRESH_ENQUEUES_PROD = 100000;
let flushId = 0;
// Jobs from this id on were created during the current flush.
let freshFrom = 0;
// Jobs queued during it, and how many of those were such new jobs. The second
// is counted only once the first is past the limit (see isRunaway).
let flushEnqueues = 0;
let freshEnqueues = 0;
// Dev: re-runs that render jobs owed themselves during it (bounded by reactivity).
let ownReruns = 0;
let reported = false;

/**
 * Production: which limit did an enqueue pass? The check before this call
 * counts every job, so that an ordinary enqueue costs no more than a counter.
 * Here, past 100,000 jobs, only the new ones matter: the queue still holds
 * every job of the flush, so those queued so far can be counted now.
 */
function isRunaway(job: SchedulerJob): boolean {
    if (job.requeues! > MAX_JOB_REQUEUES_PROD) return true;
    if (job.id < freshFrom) return false;
    freshEnqueues ||= queue.filter((queued) => queued.id >= freshFrom).length;
    return ++freshEnqueues > MAX_FRESH_ENQUEUES_PROD;
}

/**
 * Enqueue a render job, keeping the queue sorted by id. Duplicate
 * enqueues of a queued job are no-ops. Jobs queued mid-flush are placed
 * after the currently flushing position so the running loop picks them
 * up in the same flush.
 */
export function queueJob(job: SchedulerJob): void {
    // Register the drain hook on first use rather than at module load: a
    // module-level side effect is at odds with the package's
    // `sideEffects: false` declaration and could be dropped by a
    // tree-shaker. queueJob always runs during a notification wave,
    // BEFORE flushPendingEffects consults the handler at the wave's end,
    // so even the very first wave drains correctly.
    if (!registered) {
        registered = true;
        setFlushHandler(flushJobs);
    }
    if (job.queued) return;
    if (isFlushing) {
        // Runaway guards (see the guard docs above).
        const n = job.requeues = job.flush === flushId ? job.requeues! + 1 : 1;
        job.flush = flushId;
        if (!__DEV__) {
            if ((n > MAX_JOB_REQUEUES_PROD || ++flushEnqueues > MAX_FRESH_ENQUEUES_PROD) && isRunaway(job)) {
                if (!reported) {
                    reported = true;
                    console.error('[sigx] Render loop stopped: a render keeps writing state a render reads');
                }
                return;
            }
        } else if (n > MAX_JOB_REQUEUES) {
            throw new Error(
                `Unbounded render flush: render job ${job.id} was re-queued more than ` +
                `${MAX_JOB_REQUEUES} times in a single flush — a render is writing reactive ` +
                `state it depends on (directly, or via a store action called during render).`
            );
        }
    }
    job.queued = true;
    let lo = isFlushing ? flushIndex + 1 : 0;
    let hi = queue.length;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (queue[mid].id <= job.id) {
            lo = mid + 1;
        } else {
            hi = mid;
        }
    }
    queue.splice(lo, 0, job);
}

/**
 * For a render job that is queued again when it returns: only its own run can
 * have queued it, so take that back from the count (see the guard docs above).
 * The job calls this itself, so an ordinary enqueue has nothing to check.
 */
export function uncountOwnRerun(job: SchedulerJob): void {
    job.requeues!--;
    if (__DEV__) ownReruns++;
}

/**
 * Drain the queue. Re-entrant calls return immediately — jobs queued
 * while flushing are handled by the already-running loop. A throwing
 * job propagates to the write site (matching pre-queue semantics); the
 * finally block resets state so the queue can't wedge.
 */
export function flushJobs(): void {
    if (isFlushing) return;
    isFlushing = true;
    flushId++;
    freshFrom = nextId;
    flushEnqueues = freshEnqueues = 0;
    if (__DEV__) ownReruns = 0;
    reported = false;
    try {
        for (flushIndex = 0; flushIndex < queue.length; flushIndex++) {
            if (__DEV__ && flushIndex - ownReruns >= MAX_FLUSH_JOBS) {
                // Runaway guard, fresh-mount shape (see the guard docs above).
                throw new Error(
                    `Unbounded render flush: a single flush executed more than ` +
                    `${MAX_FLUSH_JOBS} render jobs — a render is writing reactive state ` +
                    `it depends on (directly, or via a store action called during render).`
                );
            }
            const job = queue[flushIndex];
            job.queued = false;
            job();
        }
    } finally {
        for (let i = flushIndex + 1; i < queue.length; i++) {
            // Only reachable when a job threw: unmark survivors so they
            // can re-queue on the next wave.
            queue[i].queued = false;
        }
        queue.length = 0;
        flushIndex = -1;
        isFlushing = false;
    }
}
