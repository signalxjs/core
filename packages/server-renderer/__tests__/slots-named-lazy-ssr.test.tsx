/**
 * Slots a component gets on the server, with the named-slot dictionary made
 * only when a child names a slot (most components have none). These tests pin
 * what that must not change: absent slots read as `undefined`, named slots
 * group every child that names them (with or without default children), a
 * `slots` prop alone gives its slots, and a slot one component installs is
 * never seen by another.
 */

import { describe, it, expect } from 'vitest';
import { component, type Define } from 'sigx';
import { renderToString } from '../src/server/index';

const Probe = component<Define.Slot<'default'> & Define.Slot<'head'> & Define.Slot<'foot'>>((ctx) => {
    return () => (
        <section>
            <header>{ctx.slots.head?.() ?? 'no-head'}</header>
            <main>{ctx.slots.default?.() ?? 'no-default'}</main>
            <footer>{ctx.slots.foot?.() ?? 'no-foot'}</footer>
            <i>{Object.keys(ctx.slots).join(',') || 'none'}</i>
        </section>
    );
}, { name: 'SlotsProbe' });

describe('on-demand named slots (SSR)', () => {
    it('a component given nothing has no slots and renders every fallback', async () => {
        const html = await renderToString(<Probe />);
        expect(html).toContain('<header>no-head</header>');
        expect(html).toContain('<main>no-default</main>');
        expect(html).toContain('<footer>no-foot</footer>');
        expect(html).toContain('<i>none</i>');
    });

    it('no component can install a slot that another component sees', async () => {
        const Writer = component((ctx) => {
            try {
                (ctx.slots as any).head = () => 'leaked';
            } catch {
                // A frozen slots object refuses the write: nothing leaks either.
            }
            return () => <b>writer</b>;
        }, { name: 'SlotsWriter' });

        const html = await renderToString(
            <div>
                <Writer />
                <Probe />
            </div>
        );
        expect(html).toContain('<header>no-head</header>');
        expect(html).not.toContain('leaked');
    });

    it('named-slot children group under their names, with or without default children', async () => {
        const html = await renderToString(
            <Probe>
                <span slot="head">h1</span>
                <em>body</em>
                <span slot="head">h2</span>
                <span slot="foot">f1</span>
            </Probe>
        );
        expect(html).toContain('<header><span slot="head">h1</span><span slot="head">h2</span></header>');
        expect(html).toContain('<main><em>body</em></main>');
        expect(html).toContain('<footer><span slot="foot">f1</span></footer>');
        expect(html).toContain('<i>default,head,foot</i>');
    });

    it('named-slot children alone give their slots and no default slot', async () => {
        const html = await renderToString(
            <Probe>
                <span slot="foot">f1</span>
                <span slot="foot">f2</span>
            </Probe>
        );
        expect(html).toContain('<header>no-head</header>');
        expect(html).toContain('<main>no-default</main>');
        expect(html).toContain('<footer><span slot="foot">f1</span><span slot="foot">f2</span></footer>');
        expect(html).toContain('<i>foot</i>');
    });

    it('a `slots` prop alone gives its slots', async () => {
        const html = await renderToString(<Probe slots={{ head: () => 'from-prop' }} />);
        expect(html).toContain('<header>from-prop</header>');
        expect(html).toContain('<i>head</i>');
    });

    it('components given nothing next to ones given slots keep their own slots', async () => {
        const html = await renderToString(
            <div>
                <Probe />
                <Probe><span slot="head">mine</span></Probe>
                <Probe />
            </div>
        );
        expect(html.match(/<header>no-head<\/header>/g)?.length).toBe(2);
        expect(html.match(/<header><span slot="head">mine<\/span><\/header>/g)?.length).toBe(1);
    });
});
