import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// 画面に出す「版」（公開した日時）。スマホが新しい版になっているかを確かめるため
const BUILD = new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });

export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(BUILD) },
  // 試用ページ（1ファイル版）では、あとから読み込む部品も1つにまとめる
  build: process.env.ARTIFACT ? { rollupOptions: { output: { inlineDynamicImports: true } } } : {},
  plugins: [
    react(),
    // ARTIFACT=1 のときは試用ページ用（オフライン機能なしの1ファイル版）
    !process.env.ARTIFACT &&
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['meguru-icon-180.png'],
      manifest: {
        name: 'めぐる — 声と写真の思い出ムービー',
        short_name: 'めぐる',
        description: '声と写真の思い出ムービー。写真・動画とその時の気持ちを記録して、ムービーのように見返せます',
        lang: 'ja',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#14110f',
        theme_color: '#14110f',
        icons: [
          { src: 'meguru-icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'meguru-icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'meguru-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // 字幕の手書き風フォント（Google Fonts）は、一度読み込んだら端末に取っておく（次からは電波がなくても使える）
        runtimeCaching: [
          {
            // BGM の曲（public/bgm）。一度読み込んだら端末に取っておく（次からは電波がなくても鳴る）
            urlPattern: ({ url }) => url.pathname.includes('/bgm/') && url.pathname.endsWith('.mp3'),
            handler: 'CacheFirst',
            options: { cacheName: 'bgm-tracks', expiration: { maxEntries: 12 } },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'caption-font-css', expiration: { maxEntries: 30 } },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.gstatic.com',
            handler: 'CacheFirst',
            options: { cacheName: 'caption-font-files', expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 365 }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
});
