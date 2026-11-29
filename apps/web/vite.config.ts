import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // 운영은 oauth2-proxy 뒤라 manifest 도 로그인 쿠키가 있어야 받는다 — 브라우저는 기본으로 쿠키 없이 받는다.
      useCredentials: true,
      includeAssets: ['favicon.ico', 'favicon.svg', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: '티끌',
        short_name: '티끌',
        description: '카드·통장 엑셀을 모아 보는 나만의 가계부',
        lang: 'ko',
        start_url: '/',
        display: 'standalone',
        background_color: '#f6f5f1',
        theme_color: '#f6f5f1',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // 금융 데이터(API 응답)는 서비스 워커 캐시에 남기지 않는다 — 앱 껍데기만 캐시한다.
      // /oauth2/ 는 로그인 콜백이다 — 서비스 워커가 캐시한 index.html 로 가로채면 로그인이 끝나지 않는다.
      workbox: { navigateFallbackDenylist: [/^\/api\//, /^\/oauth2\//], runtimeCaching: [] },
    }),
  ],
  server: { proxy: { '/api': 'http://localhost:3000' } },
});
