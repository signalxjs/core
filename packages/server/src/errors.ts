/**
 * ServerFnError — the deliberate error channel across the server-function
 * boundary (rfc-server §4/§5). A thrown ServerFnError passes through the
 * wire verbatim (`{ status, message, data }`); every other throw is masked
 * to a generic 500 in production so internals never leak.
 *
 * Identified by BRAND, never `instanceof`: in dev the Vite module runner and
 * Node can hold two copies of this module (the module-graph split documented
 * in `packages/vite/src/ssr.ts`), and `instanceof` fails across them. The
 * client stub makes an instance of this class too, from the wire.
 */
export class ServerFnError extends Error {
    readonly __sigxServerFnError = true;
    readonly status: number;
    readonly data?: unknown;
    /**
     * Set by the client stub when the endpoint sent one: `'version-skew'`
     * means that the page is from another build than the server. `declare`, so
     * that an error without a code has no such key.
     */
    declare code?: string;

    constructor(status: number, message: string, data?: unknown) {
        super(message);
        this.name = 'ServerFnError';
        this.status = status;
        this.data = data;
    }
}

/**
 * The shape a branded server-function error is guaranteed to carry.
 *
 * Assignable to `Error`. Its members are spelled out, because Velt can't take
 * an interface that extends a built-in class.
 */
export interface ServerFnErrorShape {
    name: string;
    message: string;
    stack?: string;
    cause?: unknown;
    status: number;
    /** Only set in the client, see `ServerFnError`. */
    code?: string;
    data?: unknown;
}

/**
 * Brand check for server-function errors: those thrown on the server and
 * those the client stub makes from the wire.
 */
export function isServerFnError(error: unknown): error is ServerFnErrorShape {
    return (
        typeof error === 'object' &&
        error !== null &&
        (error as { __sigxServerFnError?: unknown }).__sigxServerFnError === true
    );
}
