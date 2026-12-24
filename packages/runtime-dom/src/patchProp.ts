/**
 * DOM property patching logic.
 *
 * Handles setting/updating all element properties including styles,
 * event handlers, className, SVG attributes, form element values,
 * and custom property bindings.
 */

import { resolveTiming, createDebounceScheduler, getHandlerModifiers, handleComponentError } from '@sigx/runtime-core/internals';
import { isModel } from '@sigx/runtime-core';
import type { AppContext } from '@sigx/runtime-core';

/**
 * Stable per-event listener wrapper: re-renders swap `invoker.value`
 * instead of removing and re-adding the DOM listener for every fresh
 * inline handler closure.
 */
interface EventInvoker extends EventListener {
    /** Current user handler; receives the Event, or `detail` for CustomEvents. */
    value: (eventOrDetail: unknown) => void;
    /** App context captured at patch time — routes handler throws to app onError. */
    appContext?: AppContext | null;
    /** @internal dev-only: the prop spelling that installed this invoker. */
    srcKey?: string;
    /** @internal dev-only: the casing-collision warning has already fired. */
    warnedCollision?: boolean;
}

/**
 * Route a user event-handler throw through the app error path. Event
 * handlers have no owning component at the DOM layer (instance is null), so
 * only the app-level `onError` sees them — never an errorScope. Unhandled
 * ⇒ synchronous rethrow, preserving the browser's uncaught-error behavior.
 */
function routeEventError(e: unknown, appContext: AppContext | null | undefined): void {
    const err = e instanceof Error ? e : new Error(String(e));
    if (handleComponentError(appContext ?? null, err, null, 'event handler') !== true) {
        throw e;
    }
}

/**
 * Clear a rendering of a key that must never appear on an element.
 *
 * Declining to write is not enough on its own: the attribute can already be
 * there. A prop that held a string and now holds a `Model` was written on an
 * earlier patch, and markup can predate the skip. Cheap — the `hasAttribute`
 * guard means the usual case (nothing there) costs one lookup, and every
 * caller is an already-rare path.
 */
function clearStale(dom: Element, key: string): void {
    if (dom.hasAttribute?.(key)) dom.removeAttribute(key);
}

/**
 * The elements that got an event since their value was last patched (any
 * event: `onKeyUp` can write the state as well as `onInput`). Only they can
 * hold a text the renderer didn't write, so only their value is read before a
 * write: reading it on every input makes a render of many inputs about a third
 * slower.
 *
 * A set and not a member on the element: Velt can't add one to a DOM class.
 *
 * Elements are added by the listeners that `on*` props and `model` install anyway,
 * before the app's handler runs. A field that only a listener from outside
 * (`addEventListener`) hears is not in here and gets every write.
 */
const typedElements = new WeakSet<EventTarget>();

/**
 * Whether a text field already holds `value` (`text` is its string form).
 *
 * Writing the same text again is not free of effects: Chromium takes it as a
 * change by a script and stops checking `minlength` and `maxlength` (#827).
 * In `type="number"` the field's own text can't be read while it is no number
 * yet ('1e', '-'): it reads as '' and a model bound to it holds NaN. There, and
 * for another spelling of the same number ('1e1', '1.0'), a write would replace
 * what is being typed.
 */
function holdsValue(el: HTMLInputElement | HTMLTextAreaElement, value: unknown, text: string): boolean {
    const held = el.value;
    return held === text || (
        typeof value === 'number' && el.type === 'number'
        && (held ? +held === value : value !== value)
    );
}

export function patchProp(dom: Element, key: string, prevValue: any, nextValue: any, isSVG?: boolean, appContext?: AppContext | null) {
    // Guard: skip if dom is null (shouldn't happen but protects against edge cases)
    if (!dom) return;

    // Detect SVG context: either passed explicitly or detect from element type
    // This ensures SVG attributes are handled correctly even if renderer doesn't pass isSVG
    const isSvgElement = isSVG ?? (dom instanceof SVGElement);

    // This is a simplified version of updateProps that handles a single prop
    // But the original updateProps handled all props at once.
    // The renderer calls patchProp for each key.

    // Logic adapted from original updateProps
    const oldValue = prevValue;
    const newValue = nextValue;

    if (key === 'children' || key === 'key' || key === 'ref') return;

    // `modelModifiers` configures the model directive (trim/lazy/number/debounce);
    // it is read off the model handler in the onUpdate:modelValue branch below and
    // is never rendered to the DOM.
    if (key === 'modelModifiers') return clearStale(dom, key);

    // Hydration-strategy directives belong to the pack that reads them off the
    // component vnode (islands' `client:load` &c.). They are meaningless on an
    // element, and the SSR serializer already skips them — without this a
    // `{...rest}` props spread would render `client:load=""` on the client and
    // nothing on the server, which is a hydration mismatch as well as junk
    // markup.
    if (key.startsWith('client:')) return clearStale(dom, key);

    // A two-way `Model` reaches props under its own name (splitComponentProps
    // merges `$models` back in), so a props spread can carry one onto an
    // element, where `String(model)` would render `[object Object]`. The model
    // channel is `model` / `onUpdate:*`, never an attribute.
    if (isModel(newValue)) return clearStale(dom, key);

    if (key === 'style') {
        const el = dom as HTMLElement;
        if (typeof newValue === 'object' && newValue !== null) {
            const styleObj = newValue as Record<string, string | number | null | undefined>;
            // Remove old style properties not present in the new style object
            if (typeof oldValue === 'object' && oldValue !== null) {
                for (const oldKey in oldValue as Record<string, any>) {
                    if (!(oldKey in styleObj)) {
                        if (oldKey.startsWith('--')) {
                            el.style.removeProperty(oldKey);
                        } else {
                            (el.style as any)[oldKey] = '';
                        }
                    }
                }
            }
            for (const styleKey in styleObj) {
                const val = styleObj[styleKey];
                if (val == null || val === '') {
                    if (styleKey.startsWith('--')) {
                        el.style.removeProperty(styleKey);
                    } else {
                        (el.style as any)[styleKey] = '';
                    }
                } else {
                    if (styleKey.startsWith('--')) {
                        el.style.setProperty(styleKey, String(val));
                    } else {
                        (el.style as any)[styleKey] = val;
                    }
                }
            }
        } else if (newValue) {
            el.style.cssText = String(newValue);
        } else {
            el.style.cssText = '';
        }
    } else if (key.startsWith('on')) {
        const tagName = dom.tagName.toLowerCase();
        if (key === 'onUpdate:modelValue' && (tagName === 'input' || tagName === 'textarea' || tagName === 'select')) {
            const el = dom as HTMLElement;
            if (oldValue) {
                const wrapper = (oldValue as any).__sigx_model_handler;
                if (wrapper) {
                    // Cancel any pending debounced write so it can't fire after the
                    // handler is replaced (e.g. on re-render).
                    (wrapper as any).__sigx_cancel?.();
                    el.removeEventListener('input', wrapper);
                    el.removeEventListener('change', wrapper);
                }
            }

            if (newValue) {
                // Value-transforms (trim/number/custom) already run inside the
                // core write-back wrapper that `newValue` is. The platform only
                // maps the timing hints (lazy/debounce) the wrapper carries.
                const { lazy, debounceMs } = resolveTiming(getHandlerModifiers(newValue));

                // Trailing-edge debounce wraps the value push; created once per
                // handler instance so the timer persists across events. Scheduling
                // is shared with core; the platform owns the cancel wiring below.
                let invoke = (v: any) => (newValue as Function)(v);
                let cancel: (() => void) | undefined;
                if (debounceMs != null) {
                    const scheduler = createDebounceScheduler((v) => (newValue as Function)(v), debounceMs);
                    invoke = scheduler.invoke;
                    cancel = scheduler.cancel;
                }

                const handler = (e: Event) => {
                    const target = e.target as HTMLInputElement;
                    typedElements.add(target);
                    let val: any;

                    if (target.type === 'checkbox' || target.type === 'radio') {
                        val = target.checked;
                    } else if (target.type === 'number') {
                        val = target.valueAsNumber;
                    } else if (tagName === 'select' && (dom as HTMLSelectElement).multiple) {
                        val = Array.from((dom as HTMLSelectElement).selectedOptions).map(o => o.value);
                    } else {
                        val = target.value;
                    }

                    try {
                        invoke(val);
                    } catch (err) {
                        routeEventError(err, appContext);
                    }
                };
                (newValue as any).__sigx_model_handler = handler;
                // Expose the debounce canceller so handler replacement can clear it.
                if (cancel) (handler as any).__sigx_cancel = cancel;

                const inputType = (dom as HTMLInputElement).type;
                const isToggle = tagName === 'input' && (inputType === 'checkbox' || inputType === 'radio');
                // `.lazy` syncs text inputs on `change` (blur/enter) instead of `input`.
                if (tagName === 'select' || isToggle || lazy) {
                    el.addEventListener('change', handler);
                } else {
                    el.addEventListener('input', handler);
                }
            }
            return;
        }

        const eventName = key.slice(2).toLowerCase();
        // Store invokers on the DOM element, keyed by event name. Re-renders
        // hand fresh handler closures to patchProp constantly; swapping
        // `invoker.value` keeps the DOM listener stable instead of paying a
        // removeEventListener+addEventListener per prop per re-render.
        const handlersKey = '__sigx_event_handlers';
        let handlers = (dom as any)[handlersKey] as Map<string, EventInvoker> | undefined;
        if (!handlers) {
            handlers = new Map();
            (dom as any)[handlersKey] = handlers;
        }

        const existing = handlers.get(eventName);
        if (newValue) {
            if (existing) {
                // Two spellings of one event — `onClick` and `onclick` both
                // resolve to 'click' here — share this single invoker slot, so
                // whichever is patched last silently wins and the other handler
                // never runs. Easy to hit once props are forwarded by spread:
                // a component sets its own `onClick` while the consumer's
                // `onclick` arrives in the rest. Warn once per element+event;
                // `srcKey` is deliberately not updated, so the flip-flop across
                // re-renders does not re-warn.
                if (__DEV__ && existing.srcKey !== undefined && existing.srcKey !== key && !existing.warnedCollision) {
                    existing.warnedCollision = true;
                    console.warn(
                        `[sigx] Two props map to the same "${eventName}" listener on <${dom.tagName.toLowerCase()}>: ` +
                        `"${existing.srcKey}" and "${key}". Only the last one patched is called — ` +
                        `use one spelling, or compose the handlers into a single prop.`
                    );
                }
                existing.value = newValue;
                existing.appContext = appContext;
            } else {
                const invoker = function (e: Event) {
                    // Runs on every event, `mousemove` too: the test is cheaper
                    // than adding an element that can't hold a text.
                    if ('value' in e.target!) typedElements.add(e.target);
                    try {
                        if (e instanceof CustomEvent) {
                            invoker.value(e.detail);
                        } else {
                            invoker.value(e);
                        }
                    } catch (err) {
                        routeEventError(err, invoker.appContext);
                    }
                } as EventInvoker;
                invoker.value = newValue;
                invoker.appContext = appContext;
                if (__DEV__) invoker.srcKey = key;
                handlers.set(eventName, invoker);
                dom.addEventListener(eventName, invoker);
            }
        } else if (existing) {
            dom.removeEventListener(eventName, existing);
            handlers.delete(eventName);
        }
    } else if (key === 'className') {
        // Nullish/false removes the attribute — keeps mount/hydration output
        // consistent with SSR, which omits the attribute for these values.
        if (newValue == null || newValue === false) {
            dom.removeAttribute('class');
        } else {
            // For SVG, use setAttribute to preserve case (class works on both)
            dom.setAttribute('class', String(newValue));
        }
    } else if (key.startsWith('.')) {
        const propName = key.slice(1);
        (dom as any)[propName] = newValue;
    } else if (key.startsWith('prop:')) {
        const propName = key.slice(5);
        (dom as any)[propName] = newValue;
    } else if (isSvgElement) {
        // SVG elements: use setAttribute to preserve case-sensitive attribute names
        // SVG attributes like viewBox, preserveAspectRatio, etc. are case-sensitive
        if (key === 'innerHTML' || key === 'textContent') {
            // These can be set as properties even on SVG
            (dom as any)[key] = newValue ?? '';
        } else if (key.startsWith('xlink:')) {
            // xlink: attributes need special namespace handling
            const xlinkNS = 'http://www.w3.org/1999/xlink';
            if (newValue == null) {
                dom.removeAttributeNS(xlinkNS, key.slice(6));
            } else {
                dom.setAttributeNS(xlinkNS, key, String(newValue));
            }
        } else {
            // Standard SVG attribute - use setAttribute to preserve case
            if (newValue === true) dom.setAttribute(key, '');
            else if (newValue === false || newValue == null) dom.removeAttribute(key);
            else dom.setAttribute(key, String(newValue));
        }
    } else {
        const tagName = dom.tagName.toLowerCase();
        if ((tagName === 'input' || tagName === 'textarea' || tagName === 'select') &&
            (key === 'value' || key === 'checked')) {
            const text = String(newValue ?? '');
            if (tagName === 'select' && key === 'value') {
                // Defer setting select value until options are mounted
                queueMicrotask(() => {
                    if (Array.isArray(newValue)) {
                        // Multi-select: set selected on each matching option
                        const values = newValue as string[];
                        const options = (dom as HTMLSelectElement).options;
                        for (let i = 0; i < options.length; i++) {
                            options[i].selected = values.includes(options[i].value);
                        }
                    } else {
                        (dom as HTMLSelectElement).value = text;
                    }
                });
                return;
            }

            if (key === 'checked') {
                if (tagName === 'input') (dom as HTMLInputElement).checked = Boolean(newValue);
            } else {
                const el = dom as HTMLInputElement | HTMLTextAreaElement;
                // Read and cleared in one step (`delete` tells if it was there):
                // from here on the element holds what this patch leaves in it,
                // until the next event. Not with NaN: that differs from itself,
                // so each render patches it again.
                const typed = newValue === newValue ? typedElements.delete(el) : typedElements.has(el);
                // `null` is a mount or a hydration, which always write: only
                // that detaches the value from the element's markup, and
                // hydration goes on to remove a textarea's server-rendered text.
                // From NaN to empty, the app clears a number field that may
                // show a text like '1e', which reads as '' too.
                if (
                    oldValue === null
                    || !typed
                    || (oldValue !== oldValue && text === '')
                    || !holdsValue(el, newValue, text)
                ) {
                    el.value = text;
                }
            }
        } else if (key in dom) {
            // Skip undefined/null to avoid DOM coercing to 0 for numeric props like maxLength
            if (newValue == null) {
                // Remove attribute if it exists
                if (dom.hasAttribute?.(key)) {
                    dom.removeAttribute(key);
                }
            } else {
                try {
                    (dom as Record<string, any>)[key] = newValue;
                } catch {
                    dom.setAttribute(key, String(newValue));
                }
            }
        } else if (tagName.includes('-') && !key.includes('-')) {
            (dom as Record<string, any>)[key] = newValue;
        } else {
            if (newValue === true) dom.setAttribute(key, '');
            else if (newValue === false || newValue == null) dom.removeAttribute(key);
            else dom.setAttribute(key, String(newValue));
        }
    }
}
