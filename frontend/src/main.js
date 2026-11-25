//import './assets/main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'
// Vuetify
import 'vuetify/styles'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'


const howMuchTheme = {
  dark: false,
  colors: {
    background: '#0d1622',
    surface: '#fdfbf7',
    'surface-variant': '#f5f0e5',
    'on-surface': '#111e2b',
    'on-surface-variant': '#5c4b3b',
    primary: '#c5a059',
    'on-primary': '#0d1622',
    secondary: '#8e653c',
    'on-secondary': '#fdfbf7',
    accent: '#24382c',
    info: '#18283a',
    success: '#2e9e5b',
    warning: '#d99b26',
    error: '#c94a4a',
  },
}

const vuetify = createVuetify({
  components,
  directives,
  theme: {
    defaultTheme: 'howMuchTheme',
    themes: {
      howMuchTheme,
    },
  },
  defaults: {
    VBtn: {
      rounded: 'pill',
    },
    VTextField: {
      color: 'secondary',
      bgColor: '#fdfbf7',
    },
    VSelect: {
      color: 'secondary',
      bgColor: '#fdfbf7',
    },
    VTextarea: {
      color: 'secondary',
      bgColor: '#fdfbf7',
    },
    VDialog: {
      transition: 'dialog-bottom-transition',
    },
  },
})

import App from './App.vue'
import router from './router'

import './assets/estilo.css'

const app = createApp(App)

app.use(createPinia())
app.use(router)
app.use(vuetify)

app.mount('#app')
