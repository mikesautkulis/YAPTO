import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { buildNativeCleanupServiceWorkerJs } from './scripts/nativeServiceWorker.mjs';

function normalizeBasePath(raw?: string): string {
  const trimmed = (raw || '/').trim();
  if (!trimmed || trimmed === '/') return '/';
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

const VIRTUAL_PWA_REGISTER_ID = 'virtual:pwa-register';
const RESOLVED_VIRTUAL_PWA_REGISTER_ID = `\0${VIRTUAL_PWA_REGISTER_ID}`;

function nativeCleanupSwPlugin() {
  return {
    name: 'yapto-native-cleanup-sw',
    apply: 'build' as const,
    resolveId(id: string) {
      if (id === VIRTUAL_PWA_REGISTER_ID) {
        return RESOLVED_VIRTUAL_PWA_REGISTER_ID;
      }
      return null;
    },
    load(id: string) {
      if (id === RESOLVED_VIRTUAL_PWA_REGISTER_ID) {
        return 'export function registerSW() { return async () => {}; }\n';
      }
      return null;
    },
    generateBundle(this: {
      emitFile: (file: { type: 'asset'; fileName: string; source: string }) => void;
    }) {
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: buildNativeCleanupServiceWorkerJs(),
      });
    },
  };
}

export default defineConfig(() => {
  const base = normalizeBasePath(process.env.VITE_BASE_PATH);
  const isNativeApkBuild = process.env.VITE_NATIVE_APK === 'true';

  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      isNativeApkBuild
        ? nativeCleanupSwPlugin()
        : VitePWA({
            strategies: 'injectManifest',
            injectRegister: false,
            srcDir: 'src',
            filename: 'sw.ts',
            registerType: 'autoUpdate',
            includeAssets: [
              'favicon.ico',
              'favicon-16x16.png',
              'favicon-32x32.png',
              'yapto-icon.svg',
              'yapto-icon-line-light.svg',
              'yapto-icon-line-dark.svg',
              'apple-touch-icon.png',
              'pwa-192x192.png',
              'pwa-512x512.png',
              'pwa-maskable-512x512.png',
            ],
            manifest: {
              id: base,
              name: 'Yet Another PlainText Organizer',
              short_name: 'YAPTO',
              description:
                'Offline-first plain-text Markdown notebook, Daily Notes journal, and todo.txt task organizer.',
              theme_color: '#121316',
              background_color: '#090a0c',
              display: 'standalone',
              orientation: 'any',
              scope: base,
              start_url: base,
              share_target: {
                action: base,
                method: 'GET',
                params: {
                  title: 'title',
                  text: 'text',
                  url: 'url',
                },
              },
              icons: [
                {
                  src: `${base}pwa-192x192.png`,
                  sizes: '192x192',
                  type: 'image/png',
                  purpose: 'any',
                },
                {
                  src: `${base}pwa-512x512.png`,
                  sizes: '512x512',
                  type: 'image/png',
                  purpose: 'any',
                },
                {
                  src: `${base}pwa-maskable-512x512.png`,
                  sizes: '512x512',
                  type: 'image/png',
                  purpose: 'maskable',
                },
                {
                  src: `${base}yapto-icon.svg`,
                  sizes: 'any',
                  type: 'image/svg+xml',
                  purpose: 'any',
                },
              ],
              shortcuts: [
                {
                  name: 'Today Agenda',
                  short_name: 'Today',
                  description: 'Open unified Today tasks, checklist, and reminders',
                  url: `${base}?action=today`,
                  icons: [{ src: `${base}pwa-192x192.png`, sizes: '192x192', type: 'image/png' }],
                },
                {
                  name: 'Quick Capture',
                  short_name: 'Capture',
                  description: 'Open single-line Quick Add capture modal',
                  url: `${base}?action=quick-capture`,
                  icons: [{ src: `${base}pwa-192x192.png`, sizes: '192x192', type: 'image/png' }],
                },
                {
                  name: 'Daily Notes',
                  short_name: 'Daily',
                  description: 'Jump to today in daily-notes.md',
                  url: `${base}?action=daily-notes`,
                  icons: [{ src: `${base}pwa-192x192.png`, sizes: '192x192', type: 'image/png' }],
                },
                {
                  name: 'Tasks (todo.txt)',
                  short_name: 'Tasks',
                  description: 'Open todo.txt task list',
                  url: `${base}?action=todo`,
                  icons: [{ src: `${base}pwa-192x192.png`, sizes: '192x192', type: 'image/png' }],
                },
                {
                  name: 'Search Notes',
                  short_name: 'Search',
                  description: 'Search workspace files and lines',
                  url: `${base}?action=search`,
                  icons: [{ src: `${base}pwa-192x192.png`, sizes: '192x192', type: 'image/png' }],
                },
              ],
            },
            injectManifest: {
              globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
              globIgnores: [
                '**/vendor-markdownlint-*.js',
                '**/vendor-prettier-*.js',
                '**/dictionary-en-*.js',
                '**/vendor-jszip-*.js',
              ],
              maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
            },
            devOptions: {
              enabled: true,
              type: 'classic',
            },
          }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
      dedupe: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        '@lezer/common',
        '@lezer/highlight',
        '@lezer/lr',
        '@lezer/markdown',
        '@codemirror/state',
        '@codemirror/view',
        '@codemirror/language',
        '@codemirror/autocomplete',
        '@codemirror/lint',
      ],
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
      ],
    },
    build: {
      minify: true,
      chunkSizeWarningLimit: 800,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vite-preload',
                test: /preload-helper/,
                priority: 50,
              },
              {
                name: 'vendor-react',
                test: /node_modules[\\/](?:react|react-dom|scheduler)/,
                priority: 40,
              },
              {
                name: 'vendor-codemirror',
                test: /node_modules[\\/](?:@codemirror[\\/](?:commands|language|lint|search|state|view|autocomplete)|@lezer[\\/](?:common|highlight|lr|markdown))/,
                priority: 30,
              },
              {
                name: 'vendor-marked',
                test: /node_modules[\\/]marked/,
                priority: 26,
              },
              {
                name: 'vendor-markdownlint',
                test: /node_modules[\\/]markdownlint/,
                priority: 25,
              },
              {
                name: 'vendor-prettier',
                test: /node_modules[\\/]prettier/,
                priority: 22,
              },
              {
                name: 'vendor-icons',
                test: /node_modules[\\/]lucide-react/,
                priority: 20,
              },
              {
                name: 'vendor-jszip',
                test: /node_modules[\\/]jszip/,
                priority: 18,
              },
            ],
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
