/**
 * The JSX scenario trees (src/scenarios/build-jsx.tsx) render the same HTML,
 * byte for byte, as the hand-written jsx() trees of build.ts: hydration
 * markers, text separators and attributes included.
 */
import { describe, it, expect } from 'vitest';
import { renderToString } from '@sigx/server-renderer/server';
import { build } from '../src/scenarios/build.ts';
import { buildJsx, type JsxScenarioName } from '../src/scenarios/build-jsx.tsx';

async function expectSameHtml(scenario: JsxScenarioName): Promise<void> {
    const fromCalls = await renderToString(build(scenario));
    const fromJsx = await renderToString(buildJsx(scenario));
    expect(fromJsx.length).toBe(fromCalls.length);
    expect(fromJsx === fromCalls).toBe(true);
}

describe('benchmark scenarios written in JSX', () => {
    for (const scenario of ['small-page', 'large-table-1k', 'large-table'] as const) {
        it(`${scenario} renders the same HTML as build.ts`, () => expectSameHtml(scenario), 60_000);
    }

    // deep-tree has 265,720 components: its two renders take about half a
    // minute in a dev build, so it runs on request (SIGX_BENCH_JSX_DEEP=1).
    it.runIf(process.env.SIGX_BENCH_JSX_DEEP === '1')(
        'deep-tree renders the same HTML as build.ts', () => expectSameHtml('deep-tree'), 180_000);
});
