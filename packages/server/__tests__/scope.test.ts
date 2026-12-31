/**
 * @vitest-environment node
 *
 * The request SCOPE (rfc-server §7 v1.1, #309) — the half that OPENS what
 * `resolveInProcessContext` reads: the `__SIGX_SERVERFN_SCOPE__` seam the
 * document handlers use, the Node `IncomingMessage` normalization they need
 * (they hold no `Request`), and the endpoint scoping its own invocation.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { serverFn, type ServerFnHandlerArgs } from '../src/index';
import { contextFrom, createDetachedContext, type ServerFnContext } from '../src/context';
import { handleServerFnRequest } from '../src/server/index';
import { runInScope, toContextInit, toScopeInit, type ServerFnScope } from '../src/scope';
import { createTestServerFnContext, stubServerApp } from '../src/testing';

// The pipeline is fail-closed (rfc-server-v4 §2.1): stub an authenticated
// app so scope semantics stay the subject.
let restoreApp: () => void;
beforeEach(() => {
    restoreApp = stubServerApp({ authenticate: () => ({ id: 'tester' }) });
});
afterEach(() => {
    restoreApp();
});

const post = (symbol: string, args: unknown[] = []): Request =>
    new Request(`http://localhost/_sigx/fn/${symbol}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://localhost' },
        body: JSON.stringify({ args })
    });

/** What `createRequestHandler` hands the scope: a node request, no Request. */
const nodeRequest = (headers: Record<string, string>, url = '/orders?page=2') => ({
    url,
    method: 'GET',
    headers,
    socket: { encrypted: false }
});

describe('the seam', () => {
    it('is stamped at import — a handler can ask before any scope exists', () => {
        const scope = (globalThis as { __SIGX_SERVERFN_SCOPE__?: ServerFnScope })
            .__SIGX_SERVERFN_SCOPE__;
        // `__SIGX_SERVERFN_CONTEXT__` cannot exist until a scope is open; the
        // renderer needs to know on the FIRST request that it can open one.
        expect(typeof scope?.run).toBe('function');
    });
});

describe('node requests', () => {
    it('normalizes an IncomingMessage into the request a call reads', async () => {
        const fn = serverFn({
            handler: async ({ rq }) => ({
                href: rq.url.href,
                cookie: rq.request.headers.get('cookie'),
                method: rq.request.method
            })
        });

        await expect(
            runInScope(nodeRequest({ host: 'shop.test', cookie: 'sid=1' }), () => fn())
        ).resolves.toEqual({
            href: 'http://shop.test/orders?page=2',
            cookie: 'sid=1',
            method: 'GET'
        });
    });

    it('honors x-forwarded-proto/host behind a TLS-terminating proxy', async () => {
        const fn = serverFn({ handler: async ({ rq }) => rq.url.origin });
        await expect(
            runInScope(
                nodeRequest({
                    host: 'internal:8080',
                    'x-forwarded-proto': 'https,http',
                    'x-forwarded-host': 'shop.test'
                }),
                () => fn()
            )
        ).resolves.toBe('https://shop.test');
    });

    it('passes a WinterCG Request through untouched', () => {
        const request = new Request('https://shop.test/cart');
        expect(toContextInit(request)).toBe(request);
    });

    it('passes a partial context through untouched', () => {
        const partial = { locals: { user: 'ada' } };
        expect(toContextInit(partial)).toBe(partial);
    });

    it('does not mistake a null-headers object for a node request', () => {
        // typeof null === 'object', so a sloppier check would classify this
        // as a node request and throw in Object.entries instead.
        const partial = { headers: null } as never;
        expect(toContextInit(partial)).toBe(partial);
    });
});

describe('scoping', () => {
    it('isolates concurrent scopes — the point of AsyncLocalStorage', async () => {
        const fn = serverFn({
            handler: async ({ input: delay, rq }: ServerFnHandlerArgs<number>) => {
                await new Promise((resolve) => setTimeout(resolve, delay));
                return rq.url.pathname;
            }
        });

        // The slow request enters first and leaves last: a module-level
        // "current request" would report /fast for both.
        const [slow, fast] = await Promise.all([
            runInScope(new Request('https://shop.test/slow'), () => fn(20)),
            runInScope(new Request('https://shop.test/fast'), () => fn(0))
        ]);
        expect(slow).toBe('/slow');
        expect(fast).toBe('/fast');
    });

    it('survives awaits inside the scope, including nested calls', async () => {
        const inner = serverFn({ handler: async ({ rq }) => rq.url.pathname });
        const outer = serverFn({
            handler: async () => {
                await Promise.resolve();
                return inner();
            }
        });
        await expect(
            runInScope(new Request('https://shop.test/deep'), () => outer())
        ).resolves.toBe('/deep');
    });
});

describe('the endpoint scopes its own invocation', () => {
    it('hands the live request to a nested in-process call', async () => {
        const inner = serverFn({ handler: async ({ rq }) => rq.url.pathname });
        const outer = serverFn({ handler: async () => inner() });

        const response = await handleServerFnRequest(post('outer_fn_00000000'), {
            resolve: () => outer
        });

        expect(response.status).toBe(200);
        // Without the endpoint's scope this was the detached context, and the
        // nested read threw — a masked 500 with the live request one frame up.
        await expect(response.json()).resolves.toEqual({ data: '/_sigx/fn/outer_fn_00000000' });
    });

    it('still isolates one request from another', async () => {
        const inner = serverFn({ handler: async ({ rq }) => rq.url.search });
        const outer = serverFn({ handler: async () => inner() });
        const [a, b] = await Promise.all([
            handleServerFnRequest(
                new Request('http://localhost/_sigx/fn/outer_fn_00000000?who=a', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', origin: 'http://localhost' },
                    body: JSON.stringify({ args: [] })
                }),
                { resolve: () => outer }
            ).then((r) => r.json()),
            handleServerFnRequest(
                new Request('http://localhost/_sigx/fn/outer_fn_00000000?who=b', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', origin: 'http://localhost' },
                    body: JSON.stringify({ args: [] })
                }),
                { resolve: () => outer }
            ).then((r) => r.json())
        ]);
        expect(a).toEqual({ data: '?who=a' });
        expect(b).toEqual({ data: '?who=b' });
    });
});

/* ------------------------------------------------------------------ */
/* the per-request store (rfc-server-v3 §2.3, #494)                    */
/* ------------------------------------------------------------------ */

describe('the per-request store', () => {
    it('gives every in-process call in one scope the SAME locals bag', async () => {
        const bags: unknown[] = [];
        const capture = serverFn({
            handler: async ({ rq }) => {
                bags.push(rq.locals);
                return null;
            }
        });

        await runInScope(nodeRequest({ host: 'app.test' }), async () => {
            await capture();
            await capture();
        });
        // Before #494 each call materialized its own `{}` from the bare
        // Request the scope stored, so a guard could not hand anything to the
        // next call.
        expect(bags[0]).toBe(bags[1]);
    });

    it('lets a guard hand a value to a LATER call in the same render', async () => {
        const seed = serverFn({
            handler: async ({ rq }) => {
                rq.locals.user = 'alice';
                return null;
            }
        });
        const read = serverFn({ handler: async ({ rq }) => rq.locals.user });

        await expect(
            runInScope(nodeRequest({ host: 'app.test' }), async () => {
                await seed();
                return read();
            })
        ).resolves.toBe('alice');
    });

    it('keeps two concurrent renders apart', async () => {
        const seed = serverFn({
            handler: async ({ input: value, rq }: ServerFnHandlerArgs<string>) => {
                rq.locals.user = value;
                return null;
            }
        });
        const read = serverFn({ handler: async ({ rq }) => rq.locals.user });

        const render = async (value: string): Promise<unknown> =>
            runInScope(nodeRequest({ host: 'app.test' }), async () => {
                await seed(value);
                await new Promise((resolve) => setTimeout(resolve, 1));
                return read();
            });

        await expect(Promise.all([render('alice'), render('bob')])).resolves.toEqual([
            'alice',
            'bob'
        ]);
    });

    it('preserves the caller’s own bag by IDENTITY — the documented pre-seed', async () => {
        const seeded = { user: 'alice' };
        const read = serverFn({ handler: async ({ rq }) => rq.locals });

        const seen = await runInScope({ request: new Request('https://app.test/'), locals: seeded }, () =>
            read()
        );
        expect(seen).toBe(seeded);
    });

    it('a bare Request still carries its abort signal after the wrap', async () => {
        const controller = new AbortController();
        controller.abort();
        const read = serverFn({ handler: async ({ rq }) => rq.abortSignal.aborted });

        await expect(
            runInScope(new Request('https://app.test/', { signal: controller.signal }), () => read())
        ).resolves.toBe(true);
    });

    it('the endpoint’s own context stays the store — middleware writes reach the handler', async () => {
        const whoami = serverFn({ handler: async ({ rq }) => rq.locals.user });
        restoreApp();
        restoreApp = stubServerApp({
            middleware: [
                (rq) => {
                    rq.locals.user = 'andy';
                }
            ],
            authenticate: () => ({ id: 'tester' })
        });
        const res = await handleServerFnRequest(post('who_fn_1'), {
            resolve: () => whoami
        });
        await expect(res.json()).resolves.toEqual({ data: 'andy' });
    });
});

describe('toScopeInit', () => {
    it('adds a locals bag without copying one that already exists', () => {
        const bare = new Request('https://app.test/');
        const wrapped = toScopeInit(bare);
        expect(wrapped.request).toBe(bare);
        expect(wrapped.locals).toEqual({});

        const own = { request: bare, locals: { user: 'alice' } };
        expect(toScopeInit(own)).toBe(own);

        const node = toScopeInit(nodeRequest({ host: 'app.test' }));
        expect(node.request).toBeInstanceOf(Request);
        expect(node.locals).toEqual({});
    });
});

/* ------------------------------------------------------------------ */
/* nested scopes (rfc-server-v3 §2.7, F-D, #495)                       */
/* ------------------------------------------------------------------ */

describe('nested scopes', () => {
    /** The documented pre-seed recipe, wrapped around a render that opens its
     *  own scope with the raw node request — which is what the document
     *  handlers in @sigx/server-renderer do. */
    const render = async <T,>(fn: () => Promise<T>): Promise<T> =>
        runInScope(nodeRequest({ host: 'app.test' }, '/board'), fn);

    const preSeed = {
        request: new Request('http://app.test/board'),
        locals: { user: 'alice' } as Record<string, unknown>
    };

    it('the documented pre-seed survives the renderer’s inner scope', async () => {
        const read = serverFn({ handler: async ({ rq }) => rq.locals.user });
        // Before #495 the inner scope REPLACED the store and this was
        // undefined — silently, which is what made it the first thing an app
        // reached for and the first thing that failed.
        await expect(runInScope(preSeed, () => render(() => read()))).resolves.toBe('alice');
    });

    it('shares one store — a value written inside reaches the outer bag', async () => {
        const write = serverFn({
            handler: async ({ rq }) => {
                rq.locals.seen = true;
                return null;
            }
        });
        await runInScope(preSeed, () => render(() => write()));
        expect(preSeed.locals.seen).toBe(true);
        delete preSeed.locals.seen;
    });

    it('the inner source’s fields win where supplied', async () => {
        const read = serverFn({ handler: async ({ rq }) => [rq.url.pathname, rq.request.headers.get('cookie')] });
        const seen = await runInScope(preSeed, () =>
            runInScope(nodeRequest({ host: 'app.test', cookie: 'sid=1' }, '/board'), () => read())
        );
        // The inner request is the one in scope…
        expect(seen).toEqual(['/board', 'sid=1']);
    });

    it('a DIFFERENT url opens a fresh store', async () => {
        const read = serverFn({ handler: async ({ rq }) => rq.locals.user });
        await expect(
            runInScope(preSeed, () =>
                runInScope(nodeRequest({ host: 'app.test' }, '/other'), () => read())
            )
        ).resolves.toBeUndefined();
    });

    it('a DIFFERENT method opens a fresh store', async () => {
        const read = serverFn({ handler: async ({ rq }) => rq.locals.user });
        const inner = { ...nodeRequest({ host: 'app.test' }, '/board'), method: 'POST' };
        await expect(
            runInScope(preSeed, () => runInScope(inner, () => read()))
        ).resolves.toBeUndefined();
    });

    it('a protocol-only difference does NOT split — the proxy case', async () => {
        // The outer key is built from a hand-rolled http:// Request; the inner
        // from a node request behind a TLS-terminating proxy. Same request.
        const read = serverFn({ handler: async ({ rq }) => rq.locals.user });
        await expect(
            runInScope(preSeed, () =>
                runInScope(
                    nodeRequest({ host: 'app.test', 'x-forwarded-proto': 'https' }, '/board'),
                    () => read()
                )
            )
        ).resolves.toBe('alice');
    });

    it('an enclosing init with no request always merges — the {locals}-only pre-seed', async () => {
        const read = serverFn({ handler: async ({ rq }) => rq.locals.user });
        // Makes no claim about which request it is, so merging is unambiguous.
        await expect(
            runInScope({ locals: { user: 'bob' } }, () => render(() => read()))
        ).resolves.toBe('bob');
    });

    it('an inner source carrying its OWN locals keeps them — the isolation hatch', async () => {
        const read = serverFn({ handler: async ({ rq }) => rq.locals.user });
        await expect(
            runInScope(preSeed, () =>
                runInScope({ request: new Request('http://app.test/board'), locals: {} }, () =>
                    read()
                )
            )
        ).resolves.toBeUndefined();
    });

    it('a nested source with THROWING request/url getters does not crash the render', async () => {
        // `contextFrom`/`createDetachedContext` build `request` and `url` as
        // ENUMERABLE getters that throw when nothing supplied a request, so an
        // app forwarding its own `rq` into a nested scope walks straight into
        // the merge loop. A throwing getter means "not supplied", never a 500.
        const detached = createDetachedContext();
        expect(() => detached.request).toThrow();

        const read = serverFn({ handler: async ({ rq }) => [rq.locals.user, rq.url.pathname] });
        // The enclosing request is carried through — proof the throwing getter
        // was skipped rather than blowing up the merge. `locals` is undefined
        // because a detached context brings its OWN empty bag, which is the
        // documented isolation hatch doing exactly what it says.
        await expect(runInScope(preSeed, () => runInScope(detached, () => read()))).resolves.toEqual(
            [undefined, '/board']
        );
    });

    it('sibling (non-nested) scopes still isolate', async () => {
        const seed = serverFn({
            handler: async ({ input: value, rq }: ServerFnHandlerArgs<string>) => {
                rq.locals.user = value;
                return null;
            }
        });
        const read = serverFn({ handler: async ({ rq }) => rq.locals.user });
        const one = async (value: string): Promise<unknown> =>
            runInScope(nodeRequest({ host: 'app.test' }, '/board'), async () => {
                await seed(value);
                await new Promise((resolve) => setTimeout(resolve, 1));
                return read();
            });
        await expect(Promise.all([one('alice'), one('bob')])).resolves.toEqual(['alice', 'bob']);
    });
});

/**
 * What a merged context IS (#849). `contextFrom` reads the six
 * `ServerFnContext` members by name; everything past that is visible only to
 * code that calls the `__SIGX_SERVERFN_CONTEXT__` resolver itself.
 */
describe('the merged context', () => {
    const request = (headers?: Record<string, string>): Request =>
        new Request('http://app.test/board', { headers });

    it('never reads request/url of the enclosing context, and they still throw later', () => {
        let reads = 0;
        const enclosing = {
            get request(): Request {
                reads++;
                throw new Error('no request');
            },
            get url(): URL {
                reads++;
                throw new Error('no url');
            },
            locals: {}
        };
        // `sameRequest` asks once whether the enclosing scope names a request.
        const merged = toScopeInit({ locals: {} }, enclosing);
        expect(reads).toBe(1);
        expect(() => merged.request).toThrow('no request');
        expect(() => merged.url).toThrow('no url');
        expect(reads).toBe(3);
    });

    it('keeps the descriptive error of a detached enclosing context', () => {
        const merged = toScopeInit({ responseHeaders: new Headers() }, { locals: {} });
        expect(() => contextFrom(merged).request).toThrow('rq.request is not available');
        const detached = toScopeInit({}, createDetachedContext());
        expect(() => detached.request).toThrow('rq.request is not available');
        expect(() => detached.url).toThrow('rq.url is not available');
        const twice = toScopeInit({}, detached);
        expect(() => twice.request).toThrow('rq.request is not available');
    });

    it('takes abortSignal, responseHeaders and status from the enclosing scope', () => {
        const enclosing = {
            request: request(),
            abortSignal: new AbortController().signal,
            responseHeaders: new Headers(),
            status: vi.fn(),
            locals: {}
        };
        const rq = contextFrom(toScopeInit(request({ cookie: 'sid=1' }), enclosing));
        expect(rq.abortSignal).toBe(enclosing.abortSignal);
        expect(rq.responseHeaders).toBe(enclosing.responseHeaders);
        rq.status(201);
        expect(enclosing.status).toHaveBeenCalledWith(201);
        expect(rq.request.headers.get('cookie')).toBe('sid=1');
        expect(rq.locals).toBe(enclosing.locals);
    });

    it('a supplied value wins, also null and false; undefined does not', () => {
        const enclosing = { request: request(), responseHeaders: new Headers(), locals: {} };
        const own = { responseHeaders: new Headers(), abortSignal: new AbortController().signal };
        const merged = toScopeInit({ ...own, request: undefined, locals: undefined }, enclosing);
        expect(merged.responseHeaders).toBe(own.responseHeaders);
        expect(merged.abortSignal).toBe(own.abortSignal);
        expect(merged.request).toBe(enclosing.request);
        expect(merged.locals).toBe(enclosing.locals);

        const falsy = toScopeInit(
            { responseHeaders: null, status: false } as unknown as Partial<ServerFnContext>,
            enclosing
        );
        expect(falsy.responseHeaders).toBeNull();
        expect(falsy.status).toBe(false);
    });

    it('a member the enclosing scope gets later is seen', () => {
        const enclosing: Partial<ServerFnContext> = { locals: {} };
        const merged = toScopeInit({}, enclosing);
        expect(merged.responseHeaders).toBeUndefined();
        enclosing.responseHeaders = new Headers();
        enclosing.request = request();
        expect(merged.responseHeaders).toBe(enclosing.responseHeaders);
        expect(merged.request).toBe(enclosing.request);
    });

    it('a getter of the enclosing context sees the merged members through `this`', () => {
        const enclosing = {
            request: request(),
            get url(): URL {
                return new URL(this.request.url);
            },
            locals: {}
        };
        const merged = toScopeInit(new Request('https://app.test/board'), enclosing);
        expect(merged.url?.protocol).toBe('https:');
        // …and from two scopes further in, those of the innermost.
        const middle = toScopeInit({}, enclosing);
        const inner = toScopeInit(new Request('https://app.test/board'), middle);
        expect(inner.url?.protocol).toBe('https:');
        expect(middle.url?.protocol).toBe('http:');
    });

    it('takes members from the class of an enclosing context', () => {
        const headers = new Headers();
        class AppContext {
            locals = {};
            get responseHeaders(): Headers {
                return headers;
            }
        }
        const merged = toScopeInit({}, toScopeInit({}, new AppContext()));
        expect(merged.responseHeaders).toBe(headers);
    });

    it('merges three levels, each with its own part', () => {
        const outer = { request: request(), responseHeaders: new Headers(), locals: { user: 'a' } };
        const signal = new AbortController().signal;
        const middle = toScopeInit({ abortSignal: signal }, outer);
        const innerRequest = request({ cookie: 'sid=1' });
        const inner = toScopeInit(innerRequest, middle);
        expect(inner.request).toBe(innerRequest);
        expect(inner.abortSignal).toBe(signal);
        expect(inner.responseHeaders).toBe(outer.responseHeaders);
        expect(inner.locals).toBe(outer.locals);
        // The enclosing scopes stay as they were.
        expect(middle.request).toBe(outer.request);
        expect(Object.keys(outer)).toEqual(['request', 'responseHeaders', 'locals']);
    });

    it('a merged context is stored as is when nothing encloses it', () => {
        const merged = toScopeInit({}, { responseHeaders: new Headers(), locals: {} });
        expect(toScopeInit(merged)).toBe(merged);
    });

    it('a nested request replaces the one of a context with getter-only members', async () => {
        // `rq` itself and `createTestServerFnContext()` have `request`/`url` as
        // getters without a setter. Assigning over an inherited one threw a
        // TypeError when the merge was `Object.create(enclosing)` (#849).
        const read = serverFn({
            handler: async ({ rq }) => [rq.request.headers.get('cookie'), rq.locals.user]
        });
        for (const enclosing of [
            contextFrom({ request: request(), locals: { user: 'alice' } }),
            createTestServerFnContext({ request: request(), locals: { user: 'alice' } })
        ]) {
            await expect(
                runInScope(enclosing, () =>
                    runInScope(nodeRequest({ host: 'app.test', cookie: 'sid=1' }, '/board'), () => read())
                )
            ).resolves.toEqual(['sid=1', 'alice']);
        }
    });

    it('members can be set, and the enclosing context keeps its own', () => {
        const outer = { request: request(), responseHeaders: new Headers(), locals: {} };
        const before = outer.responseHeaders;
        const merged = toScopeInit({}, outer);
        const mine = new Headers();
        merged.responseHeaders = mine;
        merged.locals = { user: 'b' };
        expect(merged.responseHeaders).toBe(mine);
        expect(Object.keys(merged)).toContain('responseHeaders');
        expect(outer.responseHeaders).toBe(before);
        expect(outer.locals).toEqual({});
        // Set, it counts as supplied.
        expect(toScopeInit(merged, { locals: {} }).responseHeaders).toBe(mine);
    });
});

describe('the different-request notice', () => {
    it('names both keys and fires once per process', async () => {
        // The latch is a globalThis symbol precisely so it survives a second
        // module copy, so clearing it is how a test gets a clean slate —
        // asserting from a dirty one would only ever prove test order.
        const latch = Symbol.for('sigx.serverfn.warnedNestedRequest');
        delete (globalThis as Record<symbol, unknown>)[latch];
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const scope = await import('../src/scope');
            const outer = { request: new Request('http://app.test/board'), locals: {} };

            await scope.runInScope(outer, () =>
                scope.runInScope(nodeRequest({ host: 'app.test' }, '/subrequest'), () => null)
            );
            await scope.runInScope(outer, () =>
                scope.runInScope(nodeRequest({ host: 'app.test' }, '/another'), () => null)
            );

            const notices = warn.mock.calls
                .map(([m]) => String(m))
                .filter((m) => m.includes('names a different request'));
            expect(notices).toHaveLength(1);
            // Both keys, so the author can see WHY the merge was declined —
            // a host rewritten by a proxy is the likely surprise.
            expect(notices[0]).toContain('GET app.test/board');
            expect(notices[0]).toContain('GET app.test/subrequest');
            expect(notices[0]).toContain('its OWN request store');
        } finally {
            warn.mockRestore();
        }
    });

    it('survives a second copy of this module — the latch is global', async () => {
        const latch = Symbol.for('sigx.serverfn.warnedNestedRequest');
        delete (globalThis as Record<symbol, unknown>)[latch];
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const outer = { request: new Request('http://app.test/board'), locals: {} };
            const first = await import('../src/scope');
            await first.runInScope(outer, () =>
                first.runInScope(nodeRequest({ host: 'app.test' }, '/a'), () => null)
            );
            // A genuinely separate module instance, as dev's dual graph gives.
            vi.resetModules();
            const second = await import('../src/scope');
            expect(second).not.toBe(first);
            await second.runInScope(outer, () =>
                second.runInScope(nodeRequest({ host: 'app.test' }, '/b'), () => null)
            );

            const notices = warn.mock.calls
                .map(([m]) => String(m))
                .filter((m) => m.includes('names a different request'));
            expect(notices).toHaveLength(1);
        } finally {
            warn.mockRestore();
            vi.resetModules();
        }
    });
});
