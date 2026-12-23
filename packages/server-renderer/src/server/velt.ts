/**
 * @sigx/server-renderer/server for Velt builds (the `"velt"` export
 * condition): the server renderer, plus SSR writers (`writers.ts`).
 */

export * from './index';
export {
    SsrWriter,
    ssrWriter,
    removeSsrWriter,
    renderFallback,
    writeChild
} from './writers';
export type { ComponentWriter } from './writers';
