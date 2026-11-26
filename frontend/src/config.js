export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')

export const WS_URL = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`

// IDEA PARTY: en dev (Vite) usamos rutas relativas para que el proxy
// /idea-party/api → idea-party-service:3100 y /idea-party/ws → idea-party-service:3100
// funcione. En producción (Fase 6), Nginx expondrá esos mismos prefijos.
function esDesenvolupament() {
  if (typeof location === 'undefined') return false
  return ['localhost', '127.0.0.1', '::1'].includes(location.hostname) &&
         location.port === '5173'
}

const apiIdeaPartyPerDefecte = esDesenvolupament()
  ? '/idea-party/api'
  : (typeof location !== 'undefined'
      ? `${location.protocol}//${location.host}/idea-party/api`
      : '/idea-party/api')

export const IDEA_PARTY_API_BASE = (
  import.meta.env.VITE_IDEA_PARTY_API_BASE_URL || apiIdeaPartyPerDefecte
).replace(/\/$/, '')

function wsDesDeApi(api) {
  try {
    const url = new URL(api, location.href)
    url.protocol = url.protocol === 'https:' || url.protocol === 'wss:' ? 'wss:' : 'ws:'
    url.pathname = url.pathname.replace(/\/api\/?$/, '/ws')
    url.search = ''
    url.hash = ''
    return url.toString().replace(/\/$/, '')
  } catch {
    return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/idea-party/ws`
  }
}

export const IDEA_PARTY_WS_URL = (
  import.meta.env.VITE_IDEA_PARTY_WS_URL || wsDesDeApi(IDEA_PARTY_API_BASE)
).replace(/\/$/, '')
