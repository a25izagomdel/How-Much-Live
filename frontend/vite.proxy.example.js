// Integra este bloque server en tu vite.config.js actual.
// Conserva los plugins que ya utilices (Vue, Vuetify, etc.).
export default {
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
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
}
