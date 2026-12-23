/**
 * The check after a publish wave: wait until the registry serves every package
 * at its version.
 *
 * npm accepts a publish minutes before `npm view` shows it ("may take a few
 * minutes to become available"), and how long differs per package. So the wave
 * has ONE time budget, and each round reads only the packages still missing. A
 * budget per package gave up on the slowest one after two minutes and failed a
 * complete release (#723, #810). The check ends with the round that finds the
 * last one, so the length of the budget costs a normal release nothing.
 */

const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * @param {{ name: string, version: string }[]} packages
 * @param {(name: string) => string | null} read What the registry serves now.
 * @returns {Promise<{ name: string, expected: string, actual: string | null }[]>}
 *   The packages still missing when the budget ran out; empty when all are there.
 */
export async function waitForVersions(packages, read, {
    budgetMs = 10 * 60_000,
    delayMs = 15_000,
    onVisible = () => {},
    onWaiting = () => {},
    sleep = sleepMs,
    now = Date.now
} = {}) {
    const started = now();
    let missing = packages.map(({ name, version }) => ({ name, expected: version, actual: null }));
    for (let round = 1; ; round++) {
        const still = [];
        for (const pkg of missing) {
            pkg.actual = read(pkg.name);
            if (pkg.actual === pkg.expected) onVisible(pkg, now() - started, round);
            else still.push(pkg);
        }
        missing = still;
        const left = budgetMs - (now() - started);
        if (missing.length === 0 || left <= 0) return missing;
        onWaiting(missing, now() - started);
        // The last round falls on the end of the budget, not short of it.
        await sleep(Math.min(delayMs, left));
    }
}
