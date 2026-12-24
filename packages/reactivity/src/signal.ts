// ============================================================================
// Signal - Reactive state primitives
// ============================================================================

import type { Dep, Signal, PrimitiveSignal, Primitive } from './types';
import { markSignal } from './signal-brand';
import { currentSubscriber, batch, startBatch, endBatch, createDep, track, trigger } from './effect';
import { getDevtoolsHook, registerReactiveProxy, notifySignalUpdated } from './devtools-hook';
import {
    isReactive,
    isIterableCollection,
    shouldNotProxy,
    reactiveToRaw,
    rawToReactive,
    createCollectionInstrumentations,
    ITERATION_KEY,
    toRaw
} from './collections';

/**
 * WeakMap from a reactive proxy to its devtools id. Lets the `set`
 * trap emit `signal:updated` without each proxy carrying an extra
 * property. Only populated when a hook is installed at signal-create
 * time — production-without-devtools never grows this map.
 */
const signalIds = new WeakMap<object, number>();

/**
 * Private key the `get` trap answers by tracking the object's ANY-WRITE dep and
 * returning `undefined`. See {@link trackAnyWrite}.
 */
const TRACK_ANY_WRITE = Symbol('sigx:trackAnyWrite');

/**
 * Subscribe the active effect to ONE dep covering every write to `target` —
 * any key, new keys, deletions, and Map/Set mutations.
 *
 * This is what a deep watcher actually wants. Subscribing per key made the
 * traversal read every value back through the `get` trap purely to reach that
 * key's dep: ~1200 reads and ~1600 `track` calls on a 200-row fixture, where
 * one subscription per object is 402 (#644). It also had to track the key-set
 * dep separately (#641), because a key nobody has read has no per-key dep yet —
 * an any-write dep subsumes that case, since the `set` trap fires it for a new
 * key as readily as for a changed one.
 *
 * Allocated lazily on first subscription, so an object nobody deep-watches
 * never creates it and its writes pay one already-loaded null check.
 *
 * A no-op on anything that is not a reactive proxy: reading an unknown symbol
 * off a plain object yields `undefined` and touches nothing.
 *
 * @internal
 */
export function trackAnyWrite(target: unknown): void {
    if (target !== null && typeof target === 'object') {
        void (target as Record<symbol, unknown>)[TRACK_ANY_WRITE];
    }
}

let accessObserver: ((target: any, key: string | symbol) => void) | null = null;

/** @internal Get the current access observer for computed/model integration */
export function getAccessObserver(): ((target: any, key: string | symbol) => void) | null {
    return accessObserver;
}

/** @internal Temporarily suspend the access observer (used by computed to prevent leakage) */
export function setAccessObserver(observer: ((target: any, key: string | symbol) => void) | null): void {
    accessObserver = observer;
}

/**
 * Detect which reactive property a selector function accesses.
 *
 * Runs `selector()` while observing property accesses and returns the
 * last `[target, key]` pair accessed, or `null` if nothing was read.
 * Used internally by the model/two-way-binding system.
 *
 * @example
 * ```ts
 * const state = signal({ form: { name: 'Alice' } });
 * const result = detectAccess(() => state.form.name);
 * // result === [state.form, 'name']
 * ```
 */
export function detectAccess(selector: () => any): [any, string | symbol] | null {
    let result: [any, string | symbol] | null = null;
    const prev = accessObserver;

    // Capture the LAST access in the property chain
    // For nested paths like state.form.displayName, this gives [state.form, "displayName"]
    // Computed getters suspend the observer before evaluating, preventing leakage
    accessObserver = (target, key) => {
        result = [target, key];
    };

    try {
        selector();
    } finally {
        accessObserver = prev;
    }

    return result;
}

/**
 * Dev-only variant of {@link detectAccess} that also reports whether the
 * selector returned a value different from the last property it read.
 *
 * A valid model getter is a property-access chain whose return value IS the
 * leaf property (`() => state.a.b` returns `state.a.b`; a writable computed
 * `() => c.value` returns `c.value`). A transformed expression like
 * `() => transform(state.x)` or `() => state.count * 2` returns something
 * other than the property it read, which means a two-way binding would write
 * the transformed value back into that property — almost never the intent.
 *
 * @internal Used by the JSX runtime to warn in development.
 */
export function detectAccessDev(
    selector: () => any
): { access: [any, string | symbol] | null; looksTransformed: boolean } {
    let result: [any, string | symbol] | null = null;
    const prev = accessObserver;

    accessObserver = (target, key) => {
        result = [target, key];
    };

    let returnValue: any;
    try {
        returnValue = selector();
    } finally {
        accessObserver = prev;
    }

    // `as` resets control-flow narrowing — TS only sees the `= null` init, not
    // the assignment that happens inside the access-observer callback.
    const access = result as [any, string | symbol] | null;
    let looksTransformed = false;
    if (access && typeof access[1] === 'string') {
        const [obj, key] = access;
        // Object.is (not !==) so a getter that legitimately returns NaN — where
        // the bound property is also NaN — isn't flagged as transformed.
        looksTransformed = !Object.is((obj as Record<string, any>)[key], returnValue);
    }

    return { access, looksTransformed };
}

const arrayInstrumentations: Record<string, Function> = {};

// Mutator methods — batch to coalesce reactive triggers. Imperative
// startBatch/endBatch (in try/finally) instead of batch(fn): these run on
// every mutator call and must not allocate a closure or copy rest args.
['push', 'pop', 'shift', 'unshift', 'splice', 'sort', 'reverse'].forEach(method => {
    const original = (Array.prototype as any)[method];
    arrayInstrumentations[method] = function (this: any) {
        startBatch();
        try {
            return original.apply(this, arguments);
        } finally {
            endBatch();
        }
    };
});

// Identity-based search methods — search against both raw and proxy values
// so that `reactiveArr.includes(rawObj)` works correctly
(['includes', 'indexOf', 'lastIndexOf'] as const).forEach(method => {
    arrayInstrumentations[method] = function (this: any, ...args: any[]) {
        const raw = toRaw(this) as any[];
        // First try on the proxy (handles proxy-wrapped search values)
        const result = (Array.prototype as any)[method].apply(this, args);
        if (result !== -1 && result !== false) {
            return result;
        }
        // Fallback: search against the raw array (handles raw object search values)
        return (Array.prototype as any)[method].apply(raw, args);
    };
});

// Set lookup for the get trap: `hasOwnProperty` walks the prototype chain
// on every array property access; this is a single hash probe.
const arrayInstrumentedKeys = new Set(Object.keys(arrayInstrumentations));

// Overload for primitive types - wraps in { value: T }, no $set (use .value instead)
/**
 * Create a reactive signal from a value.
 *
 * For primitives, wraps the value as `{ value: T }` — access and mutate via `.value`.
 * For objects, returns a deeply reactive proxy with `.$set()` for full replacement.
 *
 * @example
 * ```ts
 * const count = signal(0);
 * count.value++;
 *
 * const user = signal({ name: 'Alice' });
 * user.name = 'Bob'; // reactive
 * user.$set({ name: 'Carol' }); // replace entire object
 * ```
 */
export function signal<T extends Primitive>(target: T): PrimitiveSignal<T>;
// Overload for object types - includes $set for replacing the whole object
export function signal<T extends object>(target: T): Signal<T>;
// Implementation
export function signal<T>(target: T): PrimitiveSignal<T> | Signal<T & object> {
    // Handle primitive types by wrapping in { value: T }
    // Written out, like the collection test below: minifiers put a helper that
    // is used once into its call, as a function created on every call (#843).
    if (target === null || (typeof target !== 'object' && typeof target !== 'function')) {
        // `as unknown` keeps Velt from instantiating signal<{ value: T }>,
        // signal<{ value: { value: T } }>, … without end.
        return markSignal(signal({ value: target as unknown })) as unknown as PrimitiveSignal<T>;
    }

    const objectTarget = target as T & object;

    // Skip exotic built-ins that can't be proxied (Date, RegExp, etc.)
    // These have internal slots and will throw errors if proxied
    if (shouldNotProxy(objectTarget)) {
        return objectTarget as Signal<T & object>;
    }

    // Check if already reactive
    if (isReactive(objectTarget)) {
        return objectTarget as Signal<T & object>;
    }

    // Check if we already have a reactive version of this raw object
    const existingProxy = rawToReactive.get(objectTarget);
    if (existingProxy) {
        return existingProxy as Signal<T & object>;
    }

    // Defer depsMap allocation for non-collections (most signals).
    // Collections need the Map upfront for their write method instrumentations.
    const ctor = objectTarget.constructor as unknown;
    const isCollectionTarget = ctor === Map || ctor === Set || ctor === WeakMap || ctor === WeakSet;
    let depsMap: Map<string | symbol, Dep> | null = isCollectionTarget ? new Map() : null;
    // Lazy: most signals (primitives wrapped as { value }, flat objects)
    // never read a nested object, so don't pay a WeakMap per signal().
    let reactiveCache: WeakMap<object, any> | null = null;
    // One dep covering EVERY write to this object (see `trackAnyWrite`).
    // Held in the closure rather than in depsMap so the write path costs a
    // null check on an already-loaded slot instead of a second Map lookup —
    // this is the hottest path in the library and most objects never allocate
    // it at all.
    let anyWriteDep: Dep | null = null;

    // DevTools id — only minted when a hook is currently installed.
    // The id stays on the proxy for the rest of its life via
    // `signalIds` so the `set` trap can include it in updates without
    // a per-write hook lookup.
    let signalId: number | null = null;
    if (__DEV__) {
        const hookAtCreate = getDevtoolsHook();
        if (hookAtCreate) {
            signalId = hookAtCreate.nextId();
            hookAtCreate.emit({
                type: 'signal:created',
                id: signalId,
                kind: isCollectionTarget ? 'collection' : 'object',
                ownerComponentId: hookAtCreate.currentOwner,
            });
        }
    }

    // Helper to get or create the dependency slot for a key
    const getOrCreateDep = (key: string | symbol): Dep => {
        if (!depsMap) depsMap = new Map();
        let dep = depsMap.get(key);
        if (!dep) {
            dep = createDep();
            depsMap.set(key, dep);
        }
        return dep;
    };

    // Create collection instrumentations if this is a collection.
    // The notify closure routes Map/Set mutations through the same
    // devtools emit path as plain object property writes. The proxy is
    // installed via setProxy right after construction below.
    const collectionSupport = isCollectionTarget
        ? createCollectionInstrumentations(objectTarget, depsMap!, getOrCreateDep, (key) => {
            // Every Map/Set mutation routes through here, which makes it the
            // one place a collection's any-write dep (#644) can be fired —
            // `set`/`deleteProperty` never see them.
            //
            // NOT coalesced with the instrumentation's own triggers: `notify`
            // runs after their `endBatch`, so they have already flushed by the
            // time we get here, and `trigger` opens its own batch anyway. An
            // effect subscribed to BOTH this dep and the same collection's
            // key/iteration deps would therefore run twice. That takes a user
            // effect which deep-watches a collection and separately reads it;
            // a deep watcher on its own only ever holds this dep.
            if (anyWriteDep !== null) trigger(anyWriteDep);
            notifySignalUpdated(signalId, key);
        })
        : null;
    const collectionInstrumentations = collectionSupport ? collectionSupport.instrumentations : null;

    // One $set closure per proxy, created on first read (was: a fresh
    // closure per $set access).
    let setFn: ((newValue: T & object) => void) | null = null;

    const proxy = new Proxy(objectTarget, {
        get(obj, prop, receiver) {
            // Subscribe to the ANY-WRITE dep (see `trackAnyWrite` below). One
            // symbol identity compare on the hottest path in the library,
            // which is the price of letting `watch(deep)` subscribe to a whole
            // object without reading every key through this trap.
            if (prop === TRACK_ANY_WRITE) {
                if (currentSubscriber) {
                    track(anyWriteDep ??= createDep());
                }
                return undefined;
            }

            if (prop === '$set') {
                return setFn ??= (newValue: T & object) => {
                    batch(() => {
                        if (Array.isArray(obj) && Array.isArray(newValue)) {
                            const len = newValue.length;
                            for (let i = 0; i < len; i++) {
                                Reflect.set(receiver, String(i), newValue[i]);
                            }
                            Reflect.set(receiver, 'length', len);
                        } else {
                            const newKeys = Object.keys(newValue);
                            const oldKeys = Object.keys(obj);
                            for (const key of newKeys) {
                                Reflect.set(receiver, key, (newValue as any)[key]);
                            }
                            for (const key of oldKeys) {
                                if (!(key in newValue)) {
                                    Reflect.deleteProperty(receiver, key);
                                }
                            }
                        }
                    });
                };
            }

            // Handle collection instrumentations (Set, Map, WeakSet, WeakMap)
            if (collectionInstrumentations) {
                // Special handling for 'size' getter
                if (prop === 'size' && isIterableCollection(obj)) {
                    if (currentSubscriber) track(getOrCreateDep(ITERATION_KEY));
                    return (obj as Set<any> | Map<any, any>).size;
                }
                
                // Instrumented methods close over the raw target and proxy,
                // so they are returned as-is — no per-access bind. Method
                // identity is stable (m.set === m.set).
                if (prop in collectionInstrumentations) {
                    return collectionInstrumentations[prop];
                }
            }

            if (Array.isArray(obj) && typeof prop === 'string' && arrayInstrumentedKeys.has(prop)) {
                return arrayInstrumentations[prop];
            }

            const value = Reflect.get(obj, prop);

            if (accessObserver) {
                accessObserver(receiver, prop);
            }

            // Track this property access (skip for collections - they use instrumentations)
            // Skip dep set allocation entirely when no effect is listening
            if (!collectionInstrumentations && currentSubscriber) {
                const dep = getOrCreateDep(prop);
                track(dep);
            }

            // If the value is an object, make it reactive too (with caching)
            // Skip exotic built-ins like Date, RegExp, etc. that have internal slots
            if (value && typeof value === 'object' && !shouldNotProxy(value)) {
                let cached = (reactiveCache ??= new WeakMap()).get(value);
                if (!cached) {
                    cached = signal(value);
                    reactiveCache.set(value, cached);
                }
                return cached;
            }

            return value;
        },
        has(obj, prop) {
            // `'x' in obj` subscribes to the SAME per-key dep a read of
            // `obj.x` would create, so presence and value agree: adding or
            // deleting the key re-runs the subscriber either way.
            // Collections answer `has` through their instrumentations (see
            // the `get` trap) — `'x' in map` is not how a Map is queried.
            if (!collectionInstrumentations && currentSubscriber) {
                track(getOrCreateDep(prop));
            }
            return Reflect.has(obj, prop);
        },
        ownKeys(obj) {
            // Enumeration — `Object.keys`, `for…in`, object spread, rest
            // destructuring — depends on the KEY SET rather than on any one
            // value, so the key set gets a dep of its own: adding or deleting
            // a key triggers it, changing a value does not.
            //
            // This dep is ADDITIONAL, not a replacement. `Object.keys` reads
            // no values and so subscribes to the key set alone, but spread
            // and rest destructuring copy each value through the `get` trap
            // and therefore subscribe per key as well — they re-run on a
            // value change through those deps, not through this one.
            //
            // Arrays key on `length` instead of carrying a second dep, since
            // an index write already triggers it. The `set` and
            // `deleteProperty` traps below therefore route an array's
            // key-set changes to `length` too — including the two cases
            // where the key set moves but the length does not (`delete
            // list[i]`, and filling the hole it leaves). Collections track
            // iteration themselves in `collections.ts` — `ownKeys` on a Map
            // returns its internal slots, not its entries.
            //
            // Note this trap is never invoked by `obj.foo`, so plain
            // property access pays nothing for it.
            if (!collectionInstrumentations && currentSubscriber) {
                track(getOrCreateDep(Array.isArray(obj) ? 'length' : ITERATION_KEY));
            }
            return Reflect.ownKeys(obj);
        },
        set(obj, prop, newValue) {
            const isArray = Array.isArray(obj);
            const oldLength = isArray ? obj.length : 0;

            const oldValue = Reflect.get(obj, prop);

            // A key that was not there before changes the key set, which
            // enumeration subscribes to (`ownKeys`), and flips `in`, which
            // subscribes per key (`has`). Both must fire even when the new
            // value is `undefined` — the `Object.is` guard below would
            // swallow exactly that case.
            //
            // Two guards keep this off the common path, in ascending cost: a
            // defined `oldValue` means the key is already readable, so the
            // overwhelmingly common write (existing key, defined value) stops
            // at one `=== undefined`; and nothing can be listening when
            // `depsMap` is null. Only then do we pay the `hasOwnProperty`
            // probe. Measured, that probe was ~3% of a tracked write before
            // the `oldValue` guard was added.
            //
            // Known gap, deliberate: assigning over an INHERITED defined
            // property does create an own key and so does change
            // `Object.keys`, but reads as `oldValue !== undefined` here and
            // will not trigger the iteration dep. That needs a reactive
            // target whose prototype carries data properties — `signal()` is
            // called on plain objects and arrays in practice — and the price
            // of closing it is the probe on every write.
            //
            // `anyWriteDep` counts alongside `depsMap` here: a deep watcher
            // subscribes to the object without reading a single key (#644), so
            // an object can be watched while `depsMap` is still null. Without
            // this, `obj.newKey = undefined` on such an object would reach the
            // `Object.is` guard below, compare undefined to undefined, and
            // notify nobody.
            const isNewKey = oldValue === undefined && (depsMap !== null || anyWriteDep !== null) &&
                !Object.prototype.hasOwnProperty.call(obj, prop);

            const result = Reflect.set(obj, prop, newValue);

            if (isNewKey) {
                const dep = depsMap?.get(prop);
                // Arrays carry their enumeration dep on `length` (see the
                // `ownKeys` trap), so a new index routes there. That covers
                // filling a hole left by `delete list[i]`, where the key set
                // grows but `length` does not move; a plain append lands here
                // too and triggers the same pair the length-change branch
                // below would have.
                const keysDep = depsMap?.get(isArray ? 'length' : ITERATION_KEY);
                // Batch whenever more than one dep is in play, so a subscriber
                // of several runs once.
                if ((dep ? 1 : 0) + (keysDep ? 1 : 0) + (anyWriteDep ? 1 : 0) > 1) {
                    startBatch();
                    try {
                        if (dep) trigger(dep);
                        if (keysDep) trigger(keysDep);
                        if (anyWriteDep) trigger(anyWriteDep);
                    } finally {
                        endBatch();
                    }
                } else if (dep) {
                    trigger(dep);
                } else if (keysDep) {
                    trigger(keysDep);
                } else if (anyWriteDep) {
                    trigger(anyWriteDep);
                }
                notifySignalUpdated(signalId, prop);
                return result;
            }

            // Only trigger if value actually changed
            if (!Object.is(oldValue, newValue)) {
                // A deep watcher subscribed to the whole object (#644) has to
                // fire alongside whatever per-key deps do. Batching only when
                // one exists keeps the common write — no deep watcher — on
                // exactly the path it was on before, at the cost of one null
                // check against an already-loaded slot.
                const deep = anyWriteDep !== null;
                if (deep) startBatch();
                try {
                if (depsMap) {
                    // Array writes can hit several deps at once (an index
                    // plus `length`, or `length` plus truncated indices).
                    // Batch those so a subscriber of more than one runs
                    // once; the common single-dep write stays un-batched.
                    const lengthChanged = isArray && prop !== 'length' && obj.length !== oldLength;
                    const lengthShrunk = isArray && prop === 'length' &&
                        typeof newValue === 'number' && newValue < oldLength;

                    if (lengthChanged || lengthShrunk) {
                        startBatch();
                        try {
                            const dep = depsMap.get(prop);
                            if (dep) {
                                trigger(dep);
                            }
                            if (lengthChanged) {
                                const lengthDep = depsMap.get('length');
                                if (lengthDep) {
                                    trigger(lengthDep);
                                }
                            }
                            if (lengthShrunk) {
                                // Trigger indices that are now out of bounds
                                for (let i = newValue as number; i < oldLength; i++) {
                                    const idxDep = depsMap.get(String(i));
                                    if (idxDep) trigger(idxDep);
                                }
                            }
                        } finally {
                            endBatch();
                        }
                    } else {
                        const dep = depsMap.get(prop);
                        if (dep) {
                            trigger(dep);
                        }
                    }
                }
                if (deep) trigger(anyWriteDep!);
                } finally {
                    if (deep) endBatch();
                }

                // Devtools: emit on any actual state change, even if
                // nothing is currently subscribed (depsMap may be null
                // when nothing has read the signal yet). Centralized
                // via notifySignalUpdated so deleteProperty and the
                // collection instrumentations use the same path.
                notifySignalUpdated(signalId, prop);
            }

            return result;
        },
        deleteProperty(obj, prop) {
            const hasKey = Object.prototype.hasOwnProperty.call(obj, prop);
            const result = Reflect.deleteProperty(obj, prop);

            if (result && hasKey) {
                // See the matching comment in `set`: a deep watcher (#644) can
                // be subscribed while `depsMap` is still null.
                const deep = anyWriteDep !== null;
                if (deep) startBatch();
                try {
                if (depsMap) {
                    const dep = depsMap.get(prop);
                    // The key set shrank — see the `ownKeys` trap for which
                    // dep carries it. Arrays route to `length` even though
                    // `length` itself does not change: `delete list[0]`
                    // leaves a hole, so `Object.keys(list)` loses a key while
                    // the length stays put. Over-notifying a `length`
                    // subscriber is the right trade — under-notifying an
                    // enumerating one is a stale read.
                    const keysDep = depsMap.get(Array.isArray(obj) ? 'length' : ITERATION_KEY);
                    if (dep && keysDep) {
                        startBatch();
                        try {
                            trigger(dep);
                            trigger(keysDep);
                        } finally {
                            endBatch();
                        }
                    } else if (dep) {
                        trigger(dep);
                    } else if (keysDep) {
                        trigger(keysDep);
                    }
                }
                if (deep) trigger(anyWriteDep!);
                } finally {
                    if (deep) endBatch();
                }
                // Devtools: a delete is also a state change — `$set()`
                // removals route through here too, so the panel needs
                // to see them.
                notifySignalUpdated(signalId, prop);
            }
            return result;
        }
    }) as Signal<T & object>;

    // Store the raw ↔ reactive mappings
    reactiveToRaw.set(proxy, objectTarget);
    rawToReactive.set(objectTarget, proxy);

    // Late-bind the proxy into the collection instrumentations (they are
    // built before the Proxy exists).
    if (collectionSupport) collectionSupport.setProxy(proxy);

    // Associate the proxy with its devtools id so consumers can look
    // it up later (e.g. when the panel asks for a signal's current
    // value). Only populated when a hook was installed at create time.
    if (signalId !== null) {
        signalIds.set(proxy, signalId);
        registerReactiveProxy(signalId, proxy);
    }

    return proxy;
}

/**
 * Get the devtools id of a reactive proxy, or `null` if it wasn't
 * created while a hook was installed. Used by `@sigx/devtools` to
 * map proxy values to their event ids.
 */
export function getSignalId(proxy: object): number | null {
    return signalIds.get(proxy) ?? null;
}
