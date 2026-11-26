
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  base: './',
  server: {
    host: '0.0.0.0',
    port: 5173,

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
      },

      // IDEA PARTY (Fase 5): proxy al servicio en la misma red Docker
      // El contenedor idea-party-service corre en la red tr1-dam-equip2_backend_network
      '/idea-party/api': {
        target: 'http://idea-party-service:3100',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/idea-party\/api/, '/idea-party/api')
      },

      '/idea-party/ws': {
        target: 'ws://idea-party-service:3100',
        ws: true,
        rewrite: (path) => path.replace(/^\/idea-party\/ws/, '/idea-party/ws')
      }
    }
  }
});
