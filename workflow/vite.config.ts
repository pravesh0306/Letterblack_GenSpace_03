import path from 'path';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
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
      },
      build: {
        rollupOptions: {
          output: {
            manualChunks: (id) => {
              if (id.includes('node_modules')) {
                if (id.includes('react')) return 'vendor-react';
                if (id.includes('@google/genai')) return 'vendor-ai';
                if (id.includes('firebase')) return 'vendor-firebase';
                if (id.includes('axe-core')) return 'vendor-axe';
                return 'vendor-other';
              }
              if (id.includes('Timeline')) return 'components-timeline';
              if (id.includes('NodeCanvas')) return 'components-canvas';
              if (id.includes('ExportModal')) return 'components-export';
              if (id.includes('Gallery')) return 'components-gallery';
              if (id.includes('LiveAgent')) return 'components-live';
              if (id.includes('stateManager')) return 'core-state';
              if (id.includes('apiHandler')) return 'core-api';
              if (id.includes('eventBus')) return 'core-events';
            }
          }
        },
        chunkSizeWarningLimit: 600,
      },
      test: {
        globals: true,
        environment: 'jsdom',
        setupFiles: './vitest.setup.ts',
      },
    };
});
