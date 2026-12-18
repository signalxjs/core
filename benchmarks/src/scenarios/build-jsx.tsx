/**
 * The four core scenario trees of `build.ts`, written in JSX instead of
 * hand-written `jsx()` calls. Each tree is the same: same components, same
 * props, same keys, same children, so it renders the same HTML byte for byte
 * (`benchmarks/__tests__/build-jsx.test.tsx` checks this).
 *
 * This is the shape application code has. A compiler that treats JSX
 * specially (an SSR precompile, for one) sees these elements, while the
 * `jsx()` calls of `build.ts` are ordinary function calls to it.
 */
import { component, type JSXElement } from 'sigx';
import { SMALL_PAGE, ROWS_10K, ROWS_1K, DEEP_TREE, scoreColor, type TableRow } from './data.ts';

/** The scenarios this file builds. */
export type JsxScenarioName = 'small-page' | 'large-table-1k' | 'large-table' | 'deep-tree';

// --- components -------------------------------------------------------------

const Card = component<{ title: string }>((ctx) => {
    const { title } = ctx.props;
    const { slots } = ctx;
    return () => (
        <section class="card">
            <h2>{title}</h2>
            <div class="card-body">{slots.default?.()}</div>
        </section>
    );
});

const Row = component<{ row: TableRow }>((ctx) => {
    const row = ctx.props.row as TableRow;
    return () => (
        <tr class={row.active ? 'row active' : 'row'}>
            <td>{String(row.id)}</td>
            <td>{row.name}</td>
            <td>{row.email}</td>
            <td>{row.role}</td>
            <td>
                <span style={{ color: scoreColor(row.score) }}>{row.score.toFixed(2)}</span>
            </td>
            <td>{row.active ? 'yes' : 'no'}</td>
        </tr>
    );
});

const Table = component<{ rows: TableRow[] }>((ctx) => {
    const rows = ctx.props.rows as TableRow[];
    return () => (
        <table class="data">
            <tbody>{rows.map((row) => <Row key={String(row.id)} row={row} />)}</tbody>
        </table>
    );
});

// Explicit return annotations break the self-referential type inference cycle
// (Level appears in its own initializer), as in build.ts.
const Level = component<{ depth: number; branching: number }>((ctx) => {
    const { depth, branching } = ctx.props;
    return (): JSXElement => (
        <div class={`lvl lvl-${depth}`}>
            {depth <= 1
                ? 'leaf'
                : Array.from({ length: branching }, (_, i): JSXElement =>
                    <Level key={String(i)} depth={depth - 1} branching={branching} />)}
        </div>
    );
});

// --- scenario trees ----------------------------------------------------------

function smallPage(): JSXElement {
    return (
        <div id="app">
            <header>
                <h1>{SMALL_PAGE.title}</h1>
                <nav>{SMALL_PAGE.navLinks.map((l) => <a key={l.href} href={l.href}>{l.label}</a>)}</nav>
            </header>
            <main>
                {SMALL_PAGE.cards.map((c, i) => (
                    <Card key={String(i)} title={c.title}>
                        {c.paragraphs.map((p, j) => <p key={String(j)}>{p}</p>)}
                    </Card>
                ))}
            </main>
            <footer><p>{SMALL_PAGE.footer}</p></footer>
        </div>
    );
}

/** Build one scenario's component tree, as `build()` in build.ts does. */
export function buildJsx(scenario: JsxScenarioName): JSXElement {
    switch (scenario) {
        case 'small-page': return smallPage();
        case 'large-table': return <Table rows={ROWS_10K} />;
        case 'large-table-1k': return <Table rows={ROWS_1K} />;
        case 'deep-tree': return <Level depth={DEEP_TREE.depth} branching={DEEP_TREE.branching} />;
    }
}
