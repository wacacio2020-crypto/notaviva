import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  const isGhPages = process.env.GITHUB_PAGES === 'true';
  const basePath = isGhPages ? '/notaviva/' : '/';

  return {
    base: basePath,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png'],
        manifest: {
          id: basePath,
          name: 'NotaViva — Cadernos e Anotações',
          short_name: 'NotaViva',
          description: 'Aplicativo de anotações estilo Evernote com cadernos, editor rico e sincronização na nuvem e offline.',
          theme_color: '#0f172a',
          background_color: '#0f172a',
          display: 'standalone',
          start_url: basePath,
          scope: basePath,
          icons: [
            {
              src: `${basePath}pwa-192x192.png`,
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${basePath}pwa-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${basePath}pwa-maskable-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: 'Nova Nota',
              short_name: 'Nova Nota',
              description: 'Criar uma nova nota em branco',
              url: `${basePath}?action=new-note`,
              icons: [{ src: `${basePath}pwa-192x192.png`, sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Captura Rápida',
              short_name: 'Captura',
              description: 'Anotar ideia rápida na Caixa de Entrada',
              url: `${basePath}?action=quick-capture`,
              icons: [{ src: `${basePath}pwa-192x192.png`, sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Nota Diária',
              short_name: 'Hoje',
              description: 'Abrir ou criar a nota diária de hoje',
              url: `${basePath}?action=daily-note`,
              icons: [{ src: `${basePath}pwa-192x192.png`, sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Minhas Tarefas',
              short_name: 'Tarefas',
              description: 'Ver todas as listas de tarefas pendentes',
              url: `${basePath}?action=tasks`,
              icons: [{ src: `${basePath}pwa-192x192.png`, sizes: '192x192', type: 'image/png' }],
            },
          ],
          share_target: {
            action: basePath,
            method: 'GET',
            params: {
              title: 'share_title',
              text: 'share_text',
              url: 'share_url',
            },
          },
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: [
            'assets/aistudio/**',
            'assets/elk-*',
            'assets/cytoscape*',
            'assets/katex*',
            'assets/*Diagram*',
            'assets/mermaid*',
            'assets/cose-bilkent*',
            'assets/dagre*',
            'assets/graphlib*',
            'assets/d3-*',
            'assets/swimlanes*',
            'assets/grid-*',
            'assets/*-definition-*',
            'assets/chunk-*',
            'assets/render-*',
            'assets/diagram-*',
            'assets/jszip*',
          ],
          runtimeCaching: [
            {
              urlPattern: /\/assets\/.*\.(?:js|css|woff2?|ttf)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'notaviva-ondemand-assets',
                expiration: {
                  maxEntries: 150,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-firestore',
                test: /[\\/]node_modules[\\/](?:@firebase[\\/]firestore|firebase[\\/]firestore)[\\/]/,
                priority: 35,
              },
              {
                name: 'vendor-firebase-core',
                test: /[\\/]node_modules[\\/](?:firebase|@firebase)[\\/]/,
                priority: 30,
              },
              {
                name: 'vendor-react',
                test: /[\\/]node_modules[\\/](?:react|react-dom|scheduler)[\\/]/,
                priority: 25,
              },
              {
                name: 'vendor-icons',
                test: /[\\/]node_modules[\\/]lucide-react[\\/]/,
                priority: 20,
              },
              {
                name: 'vendor-sanitize',
                test: /[\\/]node_modules[\\/]dompurify[\\/]/,
                priority: 15,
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
