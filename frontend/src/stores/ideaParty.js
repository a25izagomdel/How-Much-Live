import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { IDEA_PARTY_API_BASE, IDEA_PARTY_WS_URL } from '../config'

const SESSION_KEY = 'howmuch:idea-party-session'
const MAX_ESDEVENIMENTS = 12
const UNIR_TIMEOUT_MS = 10000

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
  deadline_pausa_ms: null,
  pausa_proxima: false,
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
  'deadline_dau_ms', 'deadline_pausa_ms', 'pausa_proxima',
  'error_daus', 'taulell', 'simbols', 'posicions'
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
  // D-16: compte enrere de 5 s entre la fase de daus i la pregunta següent.
  // Format compatible amb TimerBar: deadline/araServidor/rebutLocal/durada.
  const pausa = ref(null)
  const tirant = ref(null)
  // `tirant` és només l'indicador del primer jugador amb tirada (TURN_STARTED):
  // el servidor allibera la tirada després de cada dau sense emetre un event
  // nou. `enviantDau` evita enviaments duplicats mentre la tirada és en vol.
  const enviantDau = ref(false)
  // Estat optimista: el servidor confirma amb ANSWER_RECEIVED/ROOM_STATE, però
  // fins aleshores el botó ja ha d'estar bloquejat per no enviar dues vegades.
  const respostaEnviada = ref(false)
  // Modalitat del torn obert; `modalitat_pendent` és la del torn següent.
  const modalitatActual = ref(null)
  const esdeveniments = ref([])
  const categories = ref([])

  const idPropi = computed(() => session.value.id_participant)
  const jo = computed(() => jugadors.value.find(
    (jugador) => jugador.id_participant === idPropi.value
  ) || null)
  const esHost = computed(() => jo.value?.role === 'host')
  const jaHaRespost = computed(() =>
    Boolean(idPropi.value) && (
      respostaEnviada.value || (sala.value.answered || []).includes(idPropi.value)
    )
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
    !enviantDau.value &&
    Boolean(idPropi.value) &&
    (sala.value.tirades_pendents?.[idPropi.value] ?? 0) > 0
  )
  const rutaActual = computed(() => {
    if (finalitzat.value) return '/idea-party/results'
    // Durant la fase de daus el taulell té prioritat: `resultatsTorn` encara
    // no s'ha tancat i, si no, el guard del router deixa la SPA atrapada a
    // resultats. El resum del torn es mostra al mateix taulell (B2).
    if (sala.value.fase === 'daus') return '/idea-party/board'
    if (resultatsTorn.value) return '/idea-party/results'
    if (pregunta.value) return '/idea-party/board'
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
    pausa.value = null
    tirant.value = null
    enviantDau.value = false
    respostaEnviada.value = false
    modalitatActual.value = null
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
      let temporitzador = null
      const netejarTemporitzador = () => {
        if (temporitzador !== null) {
          clearTimeout(temporitzador)
          temporitzador = null
        }
      }
      const resoldre = () => {
        if (resolt) return
        resolt = true
        netejarTemporitzador()
        resolve()
      }
      const fallar = (text) => {
        if (resolt) return
        resolt = true
        netejarTemporitzador()
        tancarSocket()
        reject(new Error(text))
      }

      socket = new WebSocket(IDEA_PARTY_WS_URL)
      temporitzador = setTimeout(
        () => fallar('La connexió amb IDEA PARTY ha trigat massa.'),
        UNIR_TIMEOUT_MS
      )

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
            modalitatActual.value = payload.pregunta?.modalitat ?? null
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
            modalitatActual.value = null
            afegirEsdeveniment('partida', 'La partida ha començat.')
            break
          case 'QUESTION_STARTED':
            aplicarEstat(payload)
            pregunta.value = payload.pregunta ?? null
            resultatsTorn.value = null
            valorPropi.value = null
            darrerDau.value = null
            pausa.value = null
            tirant.value = null
            enviantDau.value = false
            respostaEnviada.value = false
            modalitatActual.value = payload.modalitat ?? payload.pregunta?.modalitat ?? null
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
            enviantDau.value = false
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
          case 'PLAYER_MOVED': {
            // El servidor envia `posicio_from`/`posicio_to`, no `posicio`.
            const posicio = payload.posicio_to ?? payload.posicio
            jugadors.value = jugadors.value.map((jugador) =>
              jugador.id_participant === payload.id_jugador
                ? { ...jugador, posicio: posicio ?? jugador.posicio }
                : jugador
            )
            if (payload.id_jugador === idPropi.value && posicio != null) {
              afegirEsdeveniment('moviment', `Mous a la casella ${posicio}.`)
            }
            break
          }
          case 'EFFECT_APPLIED':
            afegirEsdeveniment('efecte', `Efecte ${payload.codi_efecte}.`)
            break
          case 'TURN_STARTED':
            tirant.value = payload.id_jugador ?? null
            break
          case 'NEXT_QUESTION_IN': {
            // El deadline pot venir nul·le si la sala s'ha buidat i el timer
            // està suspès: en aquest cas es compta des del moment present.
            const restant = Math.max(0, Number(payload.restant_ms ?? 5000))
            const araServidor = Number(payload.ara_servidor_ms ?? Date.now())
            const deadline = payload.deadline_ms != null
              ? Number(payload.deadline_ms)
              : araServidor + restant
            pausa.value = {
              deadline,
              araServidor,
              rebutLocal: Date.now(),
              durada: restant
            }
            afegirEsdeveniment('partida', 'Preparant la següent pregunta.')
            break
          }
          case 'GAME_FINISH':
            classificacioFinal.value = Array.isArray(payload.classificacio)
              ? payload.classificacio
              : []
            aplicarEstat({ guanyador: payload.guanyador ?? null, estat: 'acabada' })
            resultatsTorn.value = null
            pausa.value = null
            enviantDau.value = false
            respostaEnviada.value = false
            modalitatActual.value = null
            afegirEsdeveniment('final', 'La partida ha acabat.')
            break
          case 'ERROR':
            error.value = payload.message || 'No s\'ha pogut completar l\'operació.'
            errorSeq.value++
            pausa.value = null
            if (payload.code === 'NO_DICE_RIGHT' || payload.code === 'NO_DICE_PENDING') {
              enviantDau.value = false
            }
            if (payload.code === 'INVALID_ANSWER') respostaEnviada.value = false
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
  const tirarDau = () => {
    if (!potTirar.value) return false
    enviantDau.value = true
    if (!enviar({ type: 'ROLL_DICE' })) {
      enviantDau.value = false
      return false
    }
    return true
  }

  // El servidor valida BIGINT. El client només envia una cadena decimal: cap
  // Number() ni Math sobre la resposta, per no perdre precisió.
  const enviarResposta = (valor) => {
    if (jaHaRespost.value) return false
    const text = String(valor ?? '').trim()
    if (!/^-?\d{1,19}$/.test(text)) {
      error.value = 'Escriu un nombre enter vàlid.'
      errorSeq.value++
      return false
    }
    respostaEnviada.value = true
    if (!enviar({ type: 'SUBMIT_ANSWER', valor_estimat: text })) {
      respostaEnviada.value = false
      return false
    }
    return true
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
    pausa,
    tirant,
    modalitatActual,
    esdeveniments,
    categories,
    idPropi,
    jo,
    esHost,
    jaHaRespost,
    finalitzat,
    potTirar,
    rutaActual,
    carregarCategories,
    crearSala,
    unirseSala,
    restaurarSession,
    hiHaSessio,
    reset,
    marcarLlest,
    iniciarPartida,
    tirarDau,
    enviarResposta
  }
})
