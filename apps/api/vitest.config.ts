import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Nest DI 는 decorator metadata 가 필요하다 — esbuild 대신 swc 로 변환한다.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['test/**/*.test.ts'],
    fileParallelism: false,
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://tikkeul:tikkeul@localhost:54329/tikkeul_test' },
  },
});
