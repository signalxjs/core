import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
    // Vite 8 uses Oxc for JSX transforms
    oxc: {
        jsx: {
            runtime: 'automatic',
            importSource: 'sigx'
        }
    },
    test: {
        environment: 'happy-dom',
        // Defines the __DEV__ global sources rely on (see the file's comment
        // for why it's a runtime getter, not a `define`).
        setupFiles: ['./vitest.setup.ts'],
        include: ['packages/**/__tests__/**/*.test.{ts,tsx}', 'benchmarks/__tests__/**/*.test.{ts,tsx}', 'scripts/__tests__/**/*.test.mjs'],
        globals: true,
        benchmark: {
            include: ['packages/**/__tests__/**/*.bench.{ts,tsx}']
        },
        coverage: {
            provider: 'v8',
            reporter: ['text', 'json', 'html'],
            include: ['packages/*/src/**/*.ts'],
            exclude: ['**/*.d.ts', '**/index.ts', '**/*.velt.ts']
        }
    },
    resolve: {
        alias: {
            '@sigx/cache': resolve(__dirname, 'packages/cache/src/index.ts'),
            '@sigx/cloudflare': resolve(__dirname, 'packages/cloudflare/src/index.ts'),
            '@sigx/vercel': resolve(__dirname, 'packages/vercel/src/index.ts'),
            '@sigx/netlify': resolve(__dirname, 'packages/netlify/src/index.ts'),
            '@sigx/reactivity/internals': resolve(__dirname, 'packages/reactivity/src/internals.ts'),
            '@sigx/reactivity': resolve(__dirname, 'packages/reactivity/src/index.ts'),
            '@sigx/serialize/bytes': resolve(__dirname, 'packages/serialize/src/bytes.ts'),
            '@sigx/serialize/stringify': resolve(__dirname, 'packages/serialize/src/stringify.ts'),
            '@sigx/serialize': resolve(__dirname, 'packages/serialize/src/index.ts'),
            '@sigx/runtime-core/internals': resolve(__dirname, 'packages/runtime-core/src/internals.ts'),
            '@sigx/runtime-core/jsx-runtime': resolve(__dirname, 'packages/runtime-core/src/index.ts'),
            '@sigx/runtime-core/jsx-dev-runtime': resolve(__dirname, 'packages/runtime-core/src/index.ts'),
            '@sigx/runtime-core': resolve(__dirname, 'packages/runtime-core/src/index.ts'),
            '@sigx/runtime-dom/internals': resolve(__dirname, 'packages/runtime-dom/src/internals.ts'),
            '@sigx/runtime-dom/platform': resolve(__dirname, 'packages/runtime-dom/src/platform.ts'),
            '@sigx/runtime-dom': resolve(__dirname, 'packages/runtime-dom/src/index.ts'),
            '@sigx/server-renderer/server': resolve(__dirname, 'packages/server-renderer/src/server/index.ts'),
            '@sigx/server-renderer/node': resolve(__dirname, 'packages/server-renderer/src/node.ts'),
            '@sigx/server-renderer/client/scheduler': resolve(__dirname, 'packages/server-renderer/src/client/scheduler.ts'),
            '@sigx/server-renderer/client': resolve(__dirname, 'packages/server-renderer/src/client/index.ts'),
            '@sigx/server-renderer': resolve(__dirname, 'packages/server-renderer/src/index.ts'),
            '@sigx/server/client': resolve(__dirname, 'packages/server/src/client/index.ts'),
            '@sigx/server/server': resolve(__dirname, 'packages/server/src/server/index.ts'),
            '@sigx/server/node': resolve(__dirname, 'packages/server/src/node.ts'),
            '@sigx/server/testing': resolve(__dirname, 'packages/server/src/testing.ts'),
            '@sigx/server/plugin': resolve(__dirname, 'packages/server/src/plugin.ts'),
            '@sigx/server': resolve(__dirname, 'packages/server/src/index.ts'),
            '@sigx/resume/server': resolve(__dirname, 'packages/resume/src/server/index.ts'),
            '@sigx/resume/client': resolve(__dirname, 'packages/resume/src/client/index.ts'),
            '@sigx/resume/loader': resolve(__dirname, 'packages/resume/src/loader/index.ts'),
            '@sigx/resume': resolve(__dirname, 'packages/resume/src/index.ts'),
            '@sigx/ssr-islands/server': resolve(__dirname, 'packages/ssr-islands/src/server/index.ts'),
            '@sigx/ssr-islands/client': resolve(__dirname, 'packages/ssr-islands/src/client/index.ts'),
            '@sigx/ssr-islands': resolve(__dirname, 'packages/ssr-islands/src/index.ts'),
            'sigx/internals': resolve(__dirname, 'packages/sigx/src/internals.ts'),
            'sigx/jsx-runtime': resolve(__dirname, 'packages/sigx/src/jsx-runtime.ts'),
            'sigx/jsx-dev-runtime': resolve(__dirname, 'packages/sigx/src/jsx-runtime.ts'),
            'sigx': resolve(__dirname, 'packages/sigx/src/index.ts')
        }
    }
});
