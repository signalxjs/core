/**
 * Which removed list items are still in memory, for lists mounted on the client
 * and hydrated ones (#774, #812). One definition for two callers:
 *
 * - `removed-children-gc.test.ts` calls it on the sources.
 * - `node removed-children-gc.mjs` runs it on the built packages and prints the
 *   result. The minifier inlines functions, which can move a variable into the
 *   scope a component's render effect keeps, so the sources prove nothing for
 *   the production build.
 */
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { pathToFileURL } from 'node:url';

const ALL = ['a', 'b', 'c', 'd', 'e'];

/** @returns {Promise<Record<string, string[]>>} Per list, the items still in memory after all but "c" are dropped. */
export async function itemsInMemory({ component, signal, jsx, render, renderToString, hydrate }) {
    // Works at run time, so no caller needs a flag.
    setFlagsFromString('--expose_gc');
    const gc = runInNewContext('gc');

    const lists = {
        'in an element': (items) => jsx('ul', { children: items }),
        'in a slot': (items, Box) => jsx(Box, { children: items }),
        'in a slot of the slots prop': (items, Box) => jsx(Box, { slots: { default: () => items } })
    };

    function setup(list) {
        const refs = new Map();
        const ids = signal({ list: ALL });
        const Item = component(({ props }) => {
            const state = { id: props.id };
            refs.set(props.id, new WeakRef(state));
            return () => jsx('i', { children: state.id });
        });
        const Box = component(({ slots }) => () => jsx('section', { children: slots.default?.() }));
        const App = component(() => () => list(ids.list.map((id) => jsx(Item, { id, key: id })), Box));
        return { refs, ids, App };
    }

    async function drop({ refs, ids }, container) {
        if (refs.size !== ALL.length) throw new Error(`${refs.size} items were set up, expected ${ALL.length}`);
        ids.list = ['c'];
        // A WeakRef keeps its target until the running job ends, so each round
        // starts in a new one. Only a leak runs all of them.
        const left = () => [...refs].filter(([, ref]) => ref.deref() !== undefined).map(([id]) => id);
        for (let round = 0; round < 20; round++) {
            await new Promise((resolve) => setImmediate(resolve));
            gc();
            if (left().length <= 1) break;
        }
        if (container.textContent !== 'c') throw new Error(`the list shows "${container.textContent}", expected "c"`);
        return left();
    }

    const result = {};
    for (const [name, list] of Object.entries(lists)) {
        const mounted = setup(list);
        const container = document.createElement('div');
        render(jsx(mounted.App, {}), container);
        result[`mounted, ${name}`] = await drop(mounted, container);

        const hydrated = setup(list);
        const root = document.createElement('div');
        root.innerHTML = await renderToString(jsx(hydrated.App, {}));
        hydrated.refs.clear();
        const served = root.querySelector('i');
        hydrate(jsx(hydrated.App, {}), root);
        if (root.querySelector('i') !== served) throw new Error('the server markup was not hydrated');
        result[`hydrated, ${name}`] = await drop(hydrated, root);
    }
    return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const { Window } = await import('happy-dom');
    const window = new Window();
    for (const key of ['document', 'Node', 'Element', 'HTMLElement', 'Comment', 'Text']) globalThis[key] = window[key];
    globalThis.window = window;
    const [sigx, server, client] = await Promise.all([
        import('sigx'), import('@sigx/server-renderer/server'), import('@sigx/server-renderer/client')
    ]);
    console.log(JSON.stringify(await itemsInMemory({
        ...sigx, renderToString: server.renderToString, hydrate: client.hydrate
    })));
    process.exit(0);
}
