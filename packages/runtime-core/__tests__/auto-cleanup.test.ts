// The subscriptions that clean themselves up with a component must stay
// silent when there is no component to clean up with (#780).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createTopic } from '../src/messaging';
import { listTopics, onTopicCreated, subscribeTopics } from '../src/messaging/registry';
import { defineFactory } from '../src/di/factory';
import { setCurrentInstance } from '../src/component';

afterEach(() => {
    setCurrentInstance(null);
    listTopics().forEach(topic => topic.destroy());
    vi.restoreAllMocks();
});

/** Run `fn` as a component setup would, returning the cleanups it registered. */
function inSetup(fn: () => void): Array<() => void> {
    const cleanups: Array<() => void> = [];
    setCurrentInstance({ onUnmounted: (cleanup: () => void) => cleanups.push(cleanup) } as any);
    fn();
    setCurrentInstance(null);
    return cleanups;
}

const useThing = (onDispose: () => void) =>
    defineFactory(() => ({ dispose: onDispose }), 'transient')();

describe('auto-cleanup outside component setup', () => {
    it.each([
        ['Topic.subscribe', () => createTopic().subscribe(() => {})],
        ['onTopicCreated', () => onTopicCreated(() => {}).unsubscribe()],
        ['subscribeTopics', () => subscribeTopics('*', () => {}).unsubscribe()],
        ['a transient factory', () => useThing(() => {})],
    ])('%s does not warn', (_name, run) => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        run();
        expect(warn).not.toHaveBeenCalled();
    });
});

describe('auto-cleanup inside component setup', () => {
    it('Topic.subscribe unsubscribes on unmount', () => {
        const topic = createTopic<number>();
        const handler = vi.fn();
        const cleanups = inSetup(() => topic.subscribe(handler));
        cleanups.forEach(cleanup => cleanup());
        topic.publish(1);
        expect(handler).not.toHaveBeenCalled();
    });

    it('onTopicCreated unsubscribes on unmount', () => {
        const handler = vi.fn();
        const cleanups = inSetup(() => onTopicCreated(handler));
        cleanups.forEach(cleanup => cleanup());
        createTopic({ namespace: 'late' });
        expect(handler).not.toHaveBeenCalled();
    });

    it('subscribeTopics unsubscribes on unmount', () => {
        const topic = createTopic<number>({ namespace: 'ns', name: 'n' });
        const handler = vi.fn();
        const cleanups = inSetup(() => subscribeTopics('ns.*', handler));
        cleanups.forEach(cleanup => cleanup());
        topic.publish(1);
        expect(handler).not.toHaveBeenCalled();
    });

    it('a transient factory disposes on unmount', () => {
        const onDispose = vi.fn();
        const cleanups = inSetup(() => useThing(onDispose));
        cleanups.forEach(cleanup => cleanup());
        expect(onDispose).toHaveBeenCalledOnce();
    });
});
