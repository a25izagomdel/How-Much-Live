// Integra este bloque server en tu vite.config.js actual.
// Conserva los plugins que ya utilices (Vue, Vuetify, etc.).
export default {
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://backend:3000',
        changeOrigin: true
      },
      '/ws': {
        target: 'ws://backend:3000',
        ws: true
      }
    }
  }
}
