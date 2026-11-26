//import './assets/main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'
// Vuetify
import 'vuetify/styles'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { ca } from 'vuetify/locale'


const howMuchTheme = {
  dark: true,
  colors: {
    background: '#0d1622',
    surface: '#111e2b',
    'surface-variant': '#18283a',
    'on-surface': '#f7f3eb',
    'on-surface-variant': '#c8c0b4',
    primary: '#c5a059',
    'on-primary': '#0d1622',
    secondary: '#d8b774',
    'on-secondary': '#0d1622',
    accent: '#24382c',
    info: '#38bdf8',
    success: '#2e9e5b',
    warning: '#d99b26',
    error: '#e05a5a',
  },
}

const vuetify = createVuetify({
  components,
  directives,
  locale: {
    locale: 'ca',
    fallback: 'ca',
    messages: { ca },
  },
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
      color: 'primary',
      baseColor: 'rgba(197, 160, 89, 0.5)',
      bgColor: '#0d1622',
    },
    VSelect: {
      color: 'primary',
      baseColor: 'rgba(197, 160, 89, 0.5)',
      bgColor: '#0d1622',
    },
    VTextarea: {
      color: 'primary',
      baseColor: 'rgba(197, 160, 89, 0.5)',
      bgColor: '#0d1622',
    },
    VAutocomplete: {
      color: 'primary',
      baseColor: 'rgba(197, 160, 89, 0.5)',
      bgColor: '#0d1622',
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
