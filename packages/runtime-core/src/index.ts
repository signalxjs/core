// ============================================================================
// Runtime Core Package — Public API
// ============================================================================

// Platform types (public type only)
export type { ModelProcessor } from './platform.js';
export { registerModelProcessor } from './platform.js';

// Model modifiers (pluggable, cross-platform value-transform / timing primitive)
export { registerModelModifier } from './model-modifiers.js';
export type {
    ModelModifierDef,
    ModelModifierContext,
    ModelModifierTiming,
    ModelModifiers,
    ToggleModelModifiers,
    ValueModelModifiers,
    TimingModelModifiers,
} from './model-modifiers.js';

// Plugin types (public type only)
export type { ComponentPlugin } from './plugins.js';

// Internal — exposed for HMR runtime. Not part of the public API.
export { registerComponentPlugin as __registerComponentPlugin } from './plugins.js';

// App system
export { defineApp } from './app.js';
export type {
    AppConfig,
    AppLifecycleHooks,
    AppContext,
    Plugin,
    PluginInstallFn,
    MountFn,
    UnmountFn,
    RunWithContextOptions,
    App
} from './app.js';

// Component system
export {
    getCurrentInstance,
    component,
    onMounted,
    onUnmounted,
    onCreated,
    onUpdated,
    getComponentMeta
} from './component.js';
export type {
    ComponentAttributeExtensions,
    // Must stay exported from the package entry: `declare module
    // '@sigx/runtime-core'` can only merge into declarations this module
    // exports, and runtime-dom fills this one by augmentation.
    ComponentAttributes,
    Define,
    ModelBinding,
    EventDefinition,
    SlotContent,
    SlotsObject,
    EmitFn,
    PlatformTypes,
    PlatformElement,
    MountContext,
    SetupContext,
    PropsWithDefaults,
    PropsAccessor,
    ComponentSetupContext,
    ViewFn,
    SetupFn,
    ComponentFactory,
    AnyComponentFactory,
    // Taking a factory apart to build another (#535): the supported reads of
    // the `__props`/`__events`/`__ref`/`__slots` brands, which stay @internal.
    CombinedOf,
    PropsOf,
    RefOf,
    SlotsOf,
    ComponentOptions,
    Ref,
    Exposed,
    ComponentRef
} from './component.js';
export * from './compound.js';

// JSX runtime (selective — excludes internal platform processor re-exports)
export { jsx, jsxs, jsxDEV, Fragment, Text, Comment, Template } from './jsx-runtime.js';
export type { VNode, JSXChild, JSXChildren, JSXElement } from './jsx-runtime.js';
// SSR precompile exports (server builds whose compiler writes static markup
// as strings; a react-jsx build never calls them)
export {
    jsxTemplate,
    jsxTemplateString,
    jsxEscape,
    jsxEscapeString,
    jsxAttr,
    jsxSoleChild,
    jsxTextSeparator,
    jsxSoleEmpty,
    jsxVoidElements,
    jsxRuntimeAttributes
} from './jsx-precompile.js';
export type { JSXText } from './jsx-precompile.js';

// Lazy loading & <Defer>
export { lazy, isLazyComponent } from './lazy.js';
export type { LazyComponentFactory } from './lazy.js';
export { Defer } from './defer.js';
export type { DeferProps } from './defer.js';

// Value-first async — reads, writes, composition (docs/rfc-async.md)
export { useData } from './use-data.js';
export type { AsyncState, AsyncOptions, AsyncFetcherContext, Fetcher, MatchArms, KeyValue, KeyTuple, Falsy } from './use-data.js';
export type {
    AsyncStateName,
    AsyncStateBase,
    AsyncIdle,
    AsyncPending,
    AsyncReady,
    AsyncRefreshing,
    AsyncErrored,
    ValuePresence,
    ErrorArmContext,
} from './async/shared.js';
export { useAction, SupersededError } from './use-action.js';
export type { AsyncAction, AsyncActionBase, ActionOptions, RunResult } from './use-action.js';
export { all } from './all.js';
export type { AllState } from './all.js';
export { useStream } from './use-stream.js';
// The `__SIGX_ASYNC__` page blob's read/invalidate half (#449, docs/seams.md).
// The public WRITE path is `ctx.registerSerializedState` on the server
// (@sigx/server-renderer); `reviveFromServer` is public via
// `@sigx/server-renderer/client` (#434). A state-owning pack (`@sigx/store`)
// seeds from the blob through these two — the contract is in their JSDoc.
// `writeBack`/`restoredKeys` stay on /internals: they are the engine's and the
// cache pack's, not a seed reader's.
export { peekRestored, invalidateRestored } from './async/restore.js';
// The per-app type-handler registry (rfc-async §7, docs/seams.md
// `__SIGX_TYPE_HANDLERS__`) — public since rfc-server-v5 (#692), the #449
// precedent: `@sigx/server`'s app-plugin face installs an app's handlers
// through it, and a third-party pack must be able to do the same without
// `/internals`. `TYPE_HANDLER_TOKEN` itself stays internal.
export { provideTypeHandlers } from './ssr-serialize.js';

// Model (two-way binding)
export { createModel, createModelFromBinding, isModel } from './model.js';

export type { Model, ModelBindingTuple } from './model.js';

// Rest props / attribute forwarding. Forwarding leftover props onto an
// element is plain JS (`const { own, ...rest } = ctx.props`); this is the one
// piece JS cannot do, because a JSX spread is flattened by the compiler and
// later keys clobber earlier ones.
export { mergeProps } from './props.js';
export type { MergeSource } from './props.js';

// Error handling
export { errorScope } from './error-scope.js';
export type { ErrorScopeOptions } from './error-scope.js';

// Error codes
export { SigxError, SigxErrorCode } from './errors.js';
export {
    noMountFunctionError,
    renderTargetNotFoundError,
    mountTargetNotFoundError,
    asyncSetupClientError,
    errorScopeOutsideSetupError,
    provideOutsideSetupError,
    provideInvalidInjectableError,
    requiredInjectableNotProvidedError,
} from './errors.js';

// Utilities
export { Utils, isPromise } from './utils/index.js';

// Domain models & messaging
export * from './models/index.js';
export * from './messaging/index.js';

// Dependency injection
export { defineInjectable, defineProvide, useAppContext } from './di/injectable.js';
export type {
    InjectableFunction,
    Providable,
    DefineInjectableOptions,
    DefineRequiredInjectableOptions,
} from './di/injectable.js';
export * from './di/factory.js';

// Directives
export { defineDirective, isDirective } from './directives.js';
export type { DirectiveBinding, DirectiveDefinition, DirectiveDefinitionExtensions, ResolvedDirective } from './directives.js';

// The global JSX base namespace (Element, IntrinsicAttributes, ElementChildrenAttribute).
// A side-effect import of an emitted module, so it ships in dist/index.d.ts (#529).
import './jsx-types.js';

// Re-export signal from reactivity for convenience
export { signal } from '@sigx/reactivity';

// Component type guard
export { isComponent } from './renderer.js';

