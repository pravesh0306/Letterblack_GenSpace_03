import path from 'path';
import { defineConfig, loadEnv, mergeConfig } from 'vite';
import { defineConfig as defineVitestConfig } from 'vitest/config';


const viteConfig = defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
      },
      plugins: [],
      define: {
        'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY)
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});

const vitestConfig = defineVitestConfig({
  test: {
    globals: true,
    environment: 'jsdom', // or 'node' if testing server-side logic
    setupFiles: './vitest.setup.ts', // Optional: for global setup
  },
});

export default mergeConfig(viteConfig, vitestConfig);
