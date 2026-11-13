
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],

  server: {
    host: '0.0.0.0',
    port: 5173,

    // Els volums muntats de Windows a Docker no propaguen inotify.
    watch: {
      usePolling: true,
      interval: 300
    },

    proxy: {
      '/api': {
        target: 'http://game-service:3000',
        changeOrigin: true
      },

      '/ws': {
        target: 'ws://game-service:3000',
        ws: true
      },

      '/manager': {
        target: 'http://service-manager:4000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/manager/, '')
      }
    }
  }
});
