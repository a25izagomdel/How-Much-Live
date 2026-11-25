import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { IDEA_PARTY_API_BASE, IDEA_PARTY_WS_URL } from '../config'

const SESSION_KEY = 'howmuch:idea-party-session'
const MAX_ESDEVENIMENTS = 12

const sessionInicial = () => ({
  codi_partida: '',
  nom: '',
  id_participant: null,
  token: null
})

const estatInicial = () => ({
  codi_partida: '',
  estat: '',
  mode: 'idea-party',
  hostId: null,
  count: 0,
  configuracio: null,
  torn_actual: 0,
  estat_torn: '',
  fase: '',
  answered: [],
  tirades: {},
  tirades_pendents: {},
  tirats: {},
  modalitat_pendent: null,
  guanyador: null,
  ultims_resultats: null,
  deadline_vot: null,
  durada_vot_ms: null,
  deadline_dau_ms: null,
  error_daus: null,
  taulell: null,
  simbols: null,
  posicions: null
})

// Només camps públics. El token privat i qualsevol solució queden fora del Map
// del client: `joined` els lliura al seu destinatari i res més.
const CAMPS_ESTAT = [
  'codi_partida', 'estat', 'mode', 'hostId', 'count', 'configuracio',
  'torn_actual', 'estat_torn', 'fase', 'answered', 'tirades',
  'tirades_pendents', 'tirats', 'modalitat_pendent', 'guanyador',
  'ultims_resultats', 'deadline_vot', 'durada_vot_ms',
  'deadline_dau_ms', 'error_daus', 'taulell', 'simbols', 'posicions'
]

function missatgeError(delServei, resposta) {
  return delServei?.error ||
    delServei?.errors?.[0]?.message ||
    resposta ||
    'No s\'ha pogut completar l\'operació.'
}

export const useIdeaPartyStore = defineStore('ideaParty', () => {
  let socket = null
  let promesaRestauracio = null

  const connectat = ref(false)
  const carregant = ref(false)
  const error = ref(null)
  const errorSeq = ref(0)

  const session = ref(sessionInicial())
  const sala = ref(estatInicial())
  const jugadors = ref([])
  const pregunta = ref(null)
  const resultatsTorn = ref(null)
  const classificacioFinal = ref([])
  const valorPropi = ref(null)
  const darrerDau = ref(null)
  const tirant = ref(null)
  const esdeveniments = ref([])
  const categories = ref([])

  const idPropi = computed(() => session.value.id_participant)
  const jo = computed(() => jugadors.value.find(
    (jugador) => jugador.id_participant === idPropi.value
  ) || null)
  const esHost = computed(() => jo.value?.role === 'host')
  const jaHaRespost = computed(() =>
    Boolean(idPropi.value) && (sala.value.answered || []).includes(idPropi.value)
  )
  const finalitzat = computed(() =>
    sala.value.estat === 'acabada' ||
    sala.value.fase === 'final' ||
    sala.value.guanyador != null ||
    classificacioFinal.value.length > 0
  )
  const potTirar = computed(() =>
    connectat.value &&
    sala.value.estat === 'en curs' &&
    sala.value.fase === 'daus' &&
    !tirant.value &&
    Boolean(idPropi.value) &&
    (sala.value.tirades_pendents?.[idPropi.value] ?? 0) > 0
  )
  const potTancarPregunta = computed(() =>
    connectat.value && esHost.value &&
    sala.value.estat === 'en curs' && sala.value.estat_torn === 'obert'
  )
  const rutaActual = computed(() => {
    if (finalitzat.value || resultatsTorn.value) return '/idea-party/results'
    if (pregunta.value || sala.value.fase === 'daus') return '/idea-party/board'
    if (session.value.codi_partida) return '/idea-party/lobby'
    return '/'
  })

  const llegirSession = () => {
    try {
      return JSON.parse(sessionStorage.getItem(SESSION_KEY) || null)
    } catch {
      return null
    }
  }

  const guardarSession = () => {
    const actual = session.value
    if (!actual.codi_partida || !actual.id_participant || !actual.token) return
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({
      codi_partida: actual.codi_partida,
      nom: actual.nom,
      id_participant: actual.id_participant,
      token: actual.token
    }))
  }

  const eliminarSession = () => sessionStorage.removeItem(SESSION_KEY)
  const hiHaSessio = () => Boolean(llegirSession()?.codi_partida)

  const afegirEsdeveniment = (tipus, text) => {
    esdeveniments.value = [
      { tipus, text },
      ...esdeveniments.value
    ].slice(0, MAX_ESDEVENIMENTS)
  }

  const aplicarEstat = (payload) => {
    if (!payload || typeof payload !== 'object') return
    const seguent = { ...sala.value }
    for (const camp of CAMPS_ESTAT) {
      if (payload[camp] !== undefined) seguent[camp] = payload[camp]
    }
    sala.value = seguent
    if (payload.jugadors !== undefined) jugadors.value = payload.jugadors
  }

  const tancarSocket = () => {
    if (!socket) return
    const anterior = socket
    socket = null
    connectat.value = false
    anterior.onopen = null
    anterior.onmessage = null
    anterior.onerror = null
    anterior.onclose = null
    try {
      anterior.close()
    } catch {}
  }

  const buidarEstat = () => {
    sala.value = estatInicial()
    jugadors.value = []
    pregunta.value = null
    resultatsTorn.value = null
    classificacioFinal.value = []
    valorPropi.value = null
    darrerDau.value = null
    tirant.value = null
    esdeveniments.value = []
    error.value = null
  }

  const reset = () => {
    tancarSocket()
    eliminarSession()
    session.value = sessionInicial()
    buidarEstat()
  }

  const enviar = (missatge) => {
    if (!socket || socket.readyState !== WebSocket.OPEN) return false
    socket.send(JSON.stringify(missatge))
    return true
  }

  const carregarCategories = async () => {
    const resposta = await fetch(`${IDEA_PARTY_API_BASE}/catalog/categories`)
    const dades = await resposta.json().catch(() => ({}))
    if (!resposta.ok) throw new Error(missatgeError(dades, 'No s\'han pogut carregar les categories.'))
    categories.value = Array.isArray(dades) ? dades : []
    return categories.value
  }

  const crearSala = async (opcions = {}) => {
    carregant.value = true
    try {
      const resposta = await fetch(`${IDEA_PARTY_API_BASE}/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(opcions)
      })
      const dades = await resposta.json().catch(() => ({}))
      if (!resposta.ok) throw new Error(missatgeError(dades, 'No s\'ha pogut crear la sala.'))

      session.value = {
        codi_partida: dades.codi_partida ?? '',
        nom: opcions.nom ?? '',
        id_participant: dades.id_participant ?? null,
        token: dades.token ?? null
      }
      guardarSession()
      aplicarEstat({
        estat: dades.estat ?? 'esperant',
        mode: dades.mode ?? 'idea-party',
        configuracio: dades.configuracio ?? null
      })
      return dades
    } catch (err) {
      error.value = err.message
      errorSeq.value++
      throw err
    } finally {
      carregant.value = false
    }
  }

  const unirseSala = (codi_partida, nom, id_participant = null, token = null) =>
    new Promise((resolve, reject) => {
      const codi = String(codi_partida || '').trim().toUpperCase()
      const nomNet = String(nom || '').trim()
      if (!/^[A-Z0-9]{4}$/.test(codi)) {
        reject(new Error('El codi de la sala ha de tenir 4 caràcters.'))
        return
      }

      const anterior = llegirSession()
      const mateixaSessio =
        anterior?.codi_partida?.toUpperCase() === codi && anterior?.nom === nomNet
      const idFinal = id_participant ?? (mateixaSessio ? anterior.id_participant : null)
      const tokenFinal = token ?? (mateixaSessio ? anterior.token : null)

      tancarSocket()
      buidarEstat()

      let resolt = false
      let dinsSala = false
      const resoldre = () => { if (!resolt) { resolt = true; resolve() } }
      const fallar = (text) => { if (!resolt) { resolt = true; reject(new Error(text)) } }

      socket = new WebSocket(IDEA_PARTY_WS_URL)

      socket.onopen = () => {
        connectat.value = true
        enviar({
          type: 'JOIN_ROOM',
          codi_partida: codi,
          nom: nomNet,
          ...(idFinal ? { id_participant: idFinal } : {}),
          ...(tokenFinal ? { token: tokenFinal } : {})
        })
      }

      socket.onmessage = (event) => {
        let missatge
        try {
          missatge = JSON.parse(event.data)
        } catch {
          return
        }
        const payload = missatge?.payload || {}

        switch (missatge?.type) {
          case 'joined': {
            dinsSala = true
            session.value = {
              codi_partida: payload.codi_partida ?? codi,
              nom: payload.nom ?? nomNet,
              id_participant: payload.id_participant ?? idFinal,
              token: payload.token ?? tokenFinal
            }
            guardarSession()
            aplicarEstat(payload)
            pregunta.value = payload.pregunta ?? null
            resultatsTorn.value = null
            valorPropi.value = payload.valor_estimat_propi ?? null
            afegirEsdeveniment('sala', 'Sala recuperada.')
            resoldre()
            break
          }
          case 'ROOM_STATE':
            aplicarEstat(payload)
            break
          case 'GAME_STARTED':
            aplicarEstat(payload)
            pregunta.value = null
            resultatsTorn.value = null
            afegirEsdeveniment('partida', 'La partida ha començat.')
            break
          case 'QUESTION_STARTED':
            aplicarEstat(payload)
            pregunta.value = payload.pregunta ?? null
            resultatsTorn.value = null
            valorPropi.value = null
            darrerDau.value = null
            tirant.value = null
            esdeveniments.value = []
            afegirEsdeveniment('pregunta', `Torn ${payload.num_torn ?? sala.value.torn_actual}.`)
            break
          case 'ANSWER_RECEIVED':
            if (!jaHaRespost.value && idPropi.value) {
              aplicarEstat({
                answered: [...new Set([...(sala.value.answered || []), idPropi.value])]
              })
            }
            valorPropi.value = payload.valor_estimat ?? valorPropi.value
            break
          case 'QUESTION_RESULTS':
            resultatsTorn.value = payload
            valorPropi.value = null
            break
          case 'DICE_ROLLED':
            darrerDau.value = payload
            if (payload.id_jugador === idPropi.value && payload.tirades_restants != null) {
              aplicarEstat({
                tirades_pendents: {
                  ...(sala.value.tirades_pendents || {}),
                  [idPropi.value]: payload.tirades_restants
                }
              })
            }
            afegirEsdeveniment('dau', `Dau: ${payload.valor}.`)
            break
          case 'PLAYER_MOVED':
            jugadors.value = jugadors.value.map((jugador) =>
              jugador.id_participant === payload.id_jugador
                ? { ...jugador, posicio: payload.posicio ?? jugador.posicio }
                : jugador
            )
            if (payload.id_jugador === idPropi.value) {
              afegirEsdeveniment('moviment', `Mous a la casella ${payload.posicio}.`)
            }
            break
          case 'EFFECT_APPLIED':
            afegirEsdeveniment('efecte', `Efecte ${payload.codi_efecte}.`)
            break
          case 'TURN_STARTED':
            tirant.value = payload.id_jugador ?? null
            break
          case 'GAME_FINISH':
            classificacioFinal.value = Array.isArray(payload.classificacio)
              ? payload.classificacio
              : []
            aplicarEstat({ guanyador: payload.guanyador ?? null, estat: 'acabada' })
            resultatsTorn.value = null
            afegirEsdeveniment('final', 'La partida ha acabat.')
            break
          case 'ERROR':
            error.value = payload.message || 'No s\'ha pogut completar l\'operació.'
            errorSeq.value++
            if (!dinsSala) fallar(error.value)
            break
          default:
            break
        }
      }

      socket.onerror = () => {
        connectat.value = false
        fallar('No s\'ha pogut connectar amb IDEA PARTY.')
      }

      socket.onclose = () => {
        connectat.value = false
        if (!dinsSala) fallar('S\'ha tancat la connexió amb IDEA PARTY.')
      }
    })

  const restaurarSession = async () => {
    if (connectat.value && session.value.codi_partida) return true
    if (promesaRestauracio) return promesaRestauracio

    const actual = llegirSession()
    if (!actual?.codi_partida || !actual?.id_participant || !actual?.token) {
      eliminarSession()
      return false
    }

    promesaRestauracio = (async () => {
      try {
        await unirseSala(
          actual.codi_partida,
          actual.nom,
          actual.id_participant,
          actual.token
        )
        return true
      } catch {
        eliminarSession()
        return false
      } finally {
        promesaRestauracio = null
      }
    })()
    return promesaRestauracio
  }

  const marcarLlest = (llest) => enviar({ type: 'ready', ready: Boolean(llest) })
  const iniciarPartida = () => enviar({ type: 'START_GAME' })
  const tancarPregunta = () => enviar({ type: 'END_TURN' })
  const tirarDau = () => potTirar.value && enviar({ type: 'ROLL_DICE' })

  // El servidor valida BIGINT. El client només envia una cadena decimal: cap
  // Number() ni Math sobre la resposta, per no perdre precisió.
  const enviarResposta = (valor) => {
    const text = String(valor ?? '').trim()
    if (!/^-?\d{1,19}$/.test(text)) {
      error.value = 'Escriu un nombre enter vàlid.'
      errorSeq.value++
      return false
    }
    return enviar({ type: 'SUBMIT_ANSWER', valor_estimat: text })
  }

  return {
    connectat,
    carregant,
    error,
    errorSeq,
    session,
    sala,
    jugadors,
    pregunta,
    resultatsTorn,
    classificacioFinal,
    valorPropi,
    darrerDau,
    tirant,
    esdeveniments,
    categories,
    idPropi,
    jo,
    esHost,
    jaHaRespost,
    finalitzat,
    potTirar,
    potTancarPregunta,
    rutaActual,
    carregarCategories,
    crearSala,
    unirseSala,
    restaurarSession,
    hiHaSessio,
    reset,
    marcarLlest,
    iniciarPartida,
    tancarPregunta,
    tirarDau,
    enviarResposta
  }
})
