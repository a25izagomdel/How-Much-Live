export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')

export const WS_URL = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`

// IDEA PARTY té un servei i un prefix propis. Mentre no hi hagi proxy
// (Fase 6), en localhost es parla directament amb el port 3100; en un altre
// host s'espera que Nginx publiqui /idea-party/api i /idea-party/ws.
function originIdeaPartyLocal() {
  if (typeof location === 'undefined') return null
  return ['localhost', '127.0.0.1', '::1'].includes(location.hostname)
    ? 'http://localhost:3100'
    : null
}

const apiIdeaPartyPerDefecte = originIdeaPartyLocal()
  ? `${originIdeaPartyLocal()}/idea-party/api`
  : '/idea-party/api'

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
