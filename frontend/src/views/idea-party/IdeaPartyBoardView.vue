<script setup>
import { computed, ref, watch, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useIdeaPartyStore } from '../../stores/ideaParty'
import TimerBar from '../../components/TimerBar.vue'
import { formatNumeroCa } from '../../utils/format'

const router = useRouter()
const ideaParty = useIdeaPartyStore()

// Estat local de la resposta i del taulell
const resposta = ref(0)
const respostaEnviada = ref(false)
const errorVisible = ref(false)
const boardReady = ref(false)
const sortint = ref(false)
const diceAnimation = ref(false)
const movingPlayers = ref(new Set())
const cellPositions = ref(new Map())

// Taulell serpentejant: 10 columnes, tantes files com calguin.
// La casella 1 és a baix a l'esquerra i la meta a la última casella.
const BOARD_COLS = 10

const longitud = computed(() => {
  const valor = Number(ideaParty.sala.configuracio?.longitud_taulell ?? 20)
  return Number.isInteger(valor) && valor >= 2 && valor <= 100 ? valor : 20
})

const BOARD_ROWS = computed(() => Math.ceil(longitud.value / BOARD_COLS))

const caselles = computed(() => {
  const files = BOARD_ROWS.value
  const infoTaulell = new Map(
    (ideaParty.sala.taulell?.caselles ?? []).map((c) => [Number(c.numero), c])
  )
  return Array.from({ length: longitud.value }, (_, idx) => {
    const numero = idx + 1
    const filaDesDeBaix = Math.floor(idx / BOARD_COLS)
    const colEnFila = idx % BOARD_COLS
    // Files parells (des de baix): esquerra → dreta. Senars: dreta → esquerra.
    const col = filaDesDeBaix % 2 === 0
      ? colEnFila
      : BOARD_COLS - 1 - colEnFila
    const info = infoTaulell.get(numero)

    return {
      numero,
      gridColumn: col + 1,
      gridRow: files - filaDesDeBaix,
      filaDesDeBaix,
      col,
      tipus: info?.tipus ?? (numero === 1 ? 'inici' : numero === longitud.value ? 'final' : 'normal'),
      codi_efecte: info?.codi_efecte ?? null,
      sentit: info?.sentit ?? null
    }
  })
})

// CSS Grid amb aspect-ratio coincident: totes les casilles són quadrades i
// la separació és idèntica perquè no hi ha posicions percentuals.
const boardStyle = computed(() => ({
  aspectRatio: `${BOARD_COLS} / ${BOARD_ROWS.value}`,
  '--columnes': BOARD_COLS,
  '--files': BOARD_ROWS.value
}))

const cellStyle = (c) => ({
  gridColumn: c.gridColumn,
  gridRow: c.gridRow,
  '--delay': `${(c.numero % 20) * 25}ms`
})

// `fila` ve de 1 (dalt) a N (baix). La direcció depèn de la fila real
// comptada des de baix.
const fletxaDreta = (fila) => (BOARD_ROWS.value - fila) % 2 === 0

const fletxaStyle = (fila) => ({
  top: `${((fila - 0.5) / BOARD_ROWS.value) * 100}%`
})

const estrelles = Array.from({ length: 25 }, (_, i) => ({
  top: (i * 37) % 100,
  left: (i * 61) % 100,
  delay: -((i * 7) % 10),
  durada: 8 + (i % 6)
}))

const modalitat = computed(() =>
  ideaParty.modalitatActual ||
  ideaParty.pregunta?.modalitat ||
  ideaParty.sala.modalitat_pendent
)

const modalitatEtiqueta = computed(() => {
  const m = modalitat.value
  if (!m) return null
  const etiquetes = {
    rang_ampliat: 'Rang ampliat'
  }
  return etiquetes[m] || m
})

const jugadorsPerCasella = (numero) => ideaParty.jugadors.filter(
  (jugador) => (jugador.posicio ?? 0) === numero
)

const myPosition = computed(() => {
  const me = ideaParty.jugadors.find(
    (jugador) => jugador.id_participant === ideaParty.idPropi
  )
  return me?.posicio ?? 1
})

const myTirades = computed(() =>
  Number(ideaParty.sala.tirades_pendents?.[ideaParty.idPropi] ?? 0)
)

// El servidor desa `deadline_vot` en UTC sense sufix de zona; `new Date()`
// l'interpretaria com a hora local i a Europa/Madrid la barra marcaria 0 s
// des del principi. Es tracta la forma SQL `YYYY-MM-DD HH:mm:ss` com a UTC.
function parsearDeadlineUtc(deadline) {
  if (deadline instanceof Date) return deadline.getTime()
  if (typeof deadline === 'number') return deadline
  const text = String(deadline)
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text)
    ? `${text.replace(' ', 'T')}Z`
    : text
  const ms = new Date(iso).getTime()
  return Number.isFinite(ms) ? ms : null
}

let clauTimerPregunta = ''
let valorTimerPregunta = null

const preguntaTimer = computed(() => {
  const deadline = ideaParty.sala.deadline_vot
  const durada = ideaParty.sala.durada_vot_ms
  if (!deadline || !durada) {
    clauTimerPregunta = ''
    valorTimerPregunta = null
    return null
  }
  const deadlineMs = parsearDeadlineUtc(deadline)
  if (deadlineMs === null) return null
  const clau = `${deadline}|${durada}`
  // `aplicarEstat()` substitueix l'objecte `sala` a cada ROOM_STATE; sense aquesta
  // memoització TimerBar reiniciaria el compte en cada missatge de la sala.
  if (clau !== clauTimerPregunta || !valorTimerPregunta) {
    clauTimerPregunta = clau
    valorTimerPregunta = {
      deadline: deadlineMs,
      araServidor: Date.now(),
      // TimerBar fa servir performance.now(): no barrejar-ho amb Date.now().
      rebutLocal: performance.now(),
      durada
    }
  }
  return valorTimerPregunta
})

// D-16: el store rep NEXT_QUESTION_IN amb el temps restant del servidor i
// reutilitza TimerBar; el client no prenc cap decisió de joc.
const pausaTimer = computed(() => ideaParty.pausa)

const uiPhase = computed(() => {
  if (ideaParty.sala.estat === 'esperant') return 'lobby'
  if (ideaParty.finalitzat) return 'final'
  if (ideaParty.sala.fase === 'pregunta' && ideaParty.pregunta) return 'question'
  return 'board'
})

// El servidor no té una fase `resultats`: emet QUESTION_RESULTS i entra en
// fase `daus`. El resum es mostra fins que comença la tirada.
const mostrarResultats = computed(() =>
  Boolean(ideaParty.resultatsTorn) && !ideaParty.darrerDau
)

const boardBadge = computed(() => {
  if (ideaParty.finalitzat) return 'Partida acabada'
  if (pausaTimer.value) return 'Següent pregunta en 5 s'
  if (ideaParty.sala.fase === 'daus') {
    return mostrarResultats.value
      ? 'Resultats del torn'
      : 'Fase de Dau - Tira si tens tirades'
  }
  if (ideaParty.sala.fase === 'pregunta') return 'Responent pregunta...'
  return 'Esperant inici...'
})

const unitatVisible = computed(() =>
  ideaParty.pregunta?.unitat ?? ideaParty.resultatsTorn?.unitat ?? ''
)

const rangMin = computed(() => ideaParty.pregunta?.minimo ?? 0)
const rangMax = computed(() => ideaParty.pregunta?.maximo ?? 100)

const myDiceValue = computed(() => ideaParty.darrerDau?.valor ?? null)

// Dades de cada jugador per a la capçalera: dau més recent i tirades pendents.
const dauDe = (id) => ideaParty.ultimsDaus?.[id] ?? null
const tiradesDe = (id) => Number(ideaParty.sala.tirades_pendents?.[id] ?? 0)
const simbolDe = (jugador) => jugador.simbol || '★'
const autorNom = (id) => ideaParty.nomJugador(id) || (id == null ? '' : String(id))

const isGoalCell = (num) => num === longitud.value
const isStartCell = (num) => num === 1
const isMyCell = (num) => num === myPosition.value
const hasPlayers = (num) => jugadorsPerCasella(num).length > 0

const getPlayerColor = (id = null) => {
  const targetId = id ?? ideaParty.idPropi
  const colors = [
    '#c5a059', '#d8b774', '#38bdf8', '#f472b6',
    '#34d399', '#a78bfa', '#fb7185', '#fb923c'
  ]
  return colors[Math.abs((targetId || 0)) % colors.length]
}

const eventTypeClass = (tipus) => ({
  sala: 'event--room',
  partida: 'event--game',
  pregunta: 'event--question',
  dau: 'event--dice',
  resposta: 'event--answer',
  moviment: 'event--move',
  efecte: 'event--effect',
  final: 'event--final'
}[tipus] || '')

watch(() => ideaParty.darrerDau, () => {
  diceAnimation.value = true
  movingPlayers.value.delete(ideaParty.idPropi)
  setTimeout(() => { diceAnimation.value = false }, 900)
})

watch(() => ideaParty.pregunta, (pregunta) => {
  if (!pregunta) return
  const minim = Number(pregunta.minimo)
  resposta.value = Number.isFinite(minim) ? minim : 0
  respostaEnviada.value = ideaParty.jaHaRespost
  errorVisible.value = false
}, { immediate: true })

// El servidor reinicia `answered` a QUESTION_STARTED però ho envia en el
// ROOM_STATE següent. Sense aquest watch el flag local de la vista conservava
// «Resposta enviada» de la pregunta anterior i bloquejava la nova.
watch(() => ideaParty.jaHaRespost, (haRespost) => {
  respostaEnviada.value = haRespost
})

watch(() => ideaParty.valorPropi, (valor) => {
  if (valor != null && valor !== '') resposta.value = Number(valor)
})

watch(() => ideaParty.errorSeq, () => {
  errorVisible.value = Boolean(ideaParty.error)
  respostaEnviada.value = ideaParty.jaHaRespost
})

watch(() => ideaParty.jugadors, (jugadors) => {
  jugadors.forEach((jugador) => {
    const posicioAnterior = cellPositions.value.get(jugador.id_participant)
    cellPositions.value.set(jugador.id_participant, jugador.posicio)
    if (!boardReady.value || posicioAnterior == null) return
    if (jugador.posicio == null || jugador.posicio === posicioAnterior) return
    movingPlayers.value.add(jugador.id_participant)
    setTimeout(() => movingPlayers.value.delete(jugador.id_participant), 800)
  })
}, { deep: true })

watch(() => ideaParty.finalitzat, (final) => {
  if (final) router.push('/idea-party/results')
})

onMounted(() => {
  boardReady.value = true
  ideaParty.jugadors.forEach((jugador) => {
    if (jugador.posicio != null) {
      cellPositions.value.set(jugador.id_participant, jugador.posicio)
    }
  })
})

const respondre = () => {
  if (respostaEnviada.value || ideaParty.jaHaRespost) return
  if (resposta.value === null || resposta.value === '') return
  const enviada = ideaParty.enviarResposta(String(resposta.value))
  if (!enviada) return
  respostaEnviada.value = true
  errorVisible.value = false
}

const tirarDau = () => {
  if (!ideaParty.potTirar) return
  movingPlayers.value.add(ideaParty.idPropi)
  ideaParty.tirarDau()
}

// El mateix flux que lobby/resultats: el store tanca el socket, esborra la
// sessió i mostra el toast de confirmació.
const sortir = async () => {
  if (sortint.value) return
  sortint.value = true
  try {
    await ideaParty.sortirSala()
    router.push('/')
  } finally {
    sortint.value = false
  }
}
</script>

<template>
  <div class="idea-party-board" :class="{ 'board-ready': boardReady, [`phase-${uiPhase}`]: true }">
    <div class="board-bg" aria-hidden="true">
      <div class="bg-gradient"></div>
      <div class="stars">
        <span
          v-for="e in estrelles"
          :key="`${e.top}-${e.left}`"
          class="star"
          :style="{
            top: `${e.top}%`,
            left: `${e.left}%`,
            animationDelay: `${e.delay}s`,
            animationDuration: `${e.durada}s`
          }"
        ></span>
      </div>
      <div class="orbs"><div class="orb orb-1"></div><div class="orb orb-2"></div></div>
    </div>

    <div class="room-code">{{ ideaParty.sala.codi_partida || 'XXXX' }}</div>

    <div class="app-bubble app-bubble--question">
      <div class="bubble-content">
        <header class="bubble-header">
          <div class="header-left">
            <h1 class="titol">IDEA PARTY</h1>
            <div class="turn-counter">
              Torn {{ formatNumeroCa(ideaParty.sala.torn_actual) }} /
              {{ formatNumeroCa(ideaParty.pregunta?.num_torns ?? ideaParty.sala.configuracio?.num_torns) }}
            </div>
          </div>
          <div class="header-right">
            <div class="players-strip">
              <div
                v-for="p in ideaParty.jugadors"
                :key="p.id_participant"
                class="player-chip"
                :class="{
                  'player-chip--me': p.id_participant === ideaParty.idPropi,
                  'player-chip--tirant': p.id_participant === ideaParty.tirant
                }"
              >
                <div class="player-mini" :style="{ backgroundColor: getPlayerColor(p.id_participant) }">
                  {{ simbolDe(p) }}
                </div>
                <div class="player-chip__dades">
                  <span class="player-name-mini">
                    {{ p.nom }}
                    <span v-if="p.id_participant === ideaParty.idPropi" class="chip-mark">TU</span>
                    <span v-else-if="p.role === 'host'" class="chip-mark">HOST</span>
                  </span>
                  <span class="player-chip__meta">
                    <span class="position-badge">Casella {{ p.posicio ?? 1 }} / {{ longitud }}</span>
                    <span
                      v-if="dauDe(p.id_participant) != null"
                      class="dice-mini"
                      :class="{ pop: diceAnimation && p.id_participant === ideaParty.idPropi }"
                    >🎲 {{ dauDe(p.id_participant) }}</span>
                    <span v-if="tiradesDe(p.id_participant) > 0" class="chip-tirades">
                      +{{ tiradesDe(p.id_participant) }} 🎲
                    </span>
                  </span>
                </div>
              </div>
            </div>
            <button
              class="btn btn--exit"
              type="button"
              :disabled="sortint"
              @click="sortir"
            >
              Surt
            </button>
          </div>
        </header>

        <main class="bubble-body">
          <div class="bubble-main">
          <!-- ===== LOBBY ===== -->
          <section v-if="uiPhase === 'lobby'" class="card card--lobby">
            <div class="card-content">
              <h2 class="card-title">Sala preparada</h2>
              <p class="card-subtitle">Esperant jugadors... El host inicia la partida.</p>
              <div class="players-grid">
                <div
                  v-for="p in ideaParty.jugadors"
                  :key="p.id_participant"
                  class="player-card"
                  :class="{ host: p.role === 'host', me: p.id_participant === ideaParty.idPropi }"
                >
                  <div class="player-avatar" :style="{ backgroundColor: getPlayerColor(p.id_participant) }">
                    {{ p.simbol || '★' }}
                  </div>
                  <span class="player-name">{{ p.nom }}</span>
                  <span v-if="p.role === 'host'" class="host-badge">HOST</span>
                </div>
              </div>
              <button
                v-if="ideaParty.esHost"
                class="btn btn--primary btn--large"
                @click="ideaParty.iniciarPartida()"
              >
                Iniciar Partida
              </button>
            </div>
          </section>

          <!-- ===== PREGUNTA ===== -->
          <section v-if="uiPhase === 'question'" class="card card--question">
            <div class="card-content">
              <header class="card-header">
                <h2 class="card-title">{{ ideaParty.pregunta.enunciat }}</h2>
                <div v-if="modalitatEtiqueta" class="modalitat-badge">{{ modalitatEtiqueta }}</div>
              </header>

              <div class="question-body">
                <TimerBar
                  v-if="preguntaTimer"
                  :temporitzador="preguntaTimer"
                  etiqueta="Temps per respondre"
                />

                <div v-if="errorVisible && ideaParty.error" class="alert alert--error">
                  {{ ideaParty.error }}
                </div>

                <div class="answer-slider">
                  <div class="slider-value">{{ formatNumeroCa(resposta) }} {{ unitatVisible }}</div>
                  <div class="slider-track">
                    <span class="slider-min">{{ formatNumeroCa(rangMin) }}</span>
                    <input
                      v-model.number="resposta"
                      type="range"
                      :min="rangMin ?? 0"
                      :max="rangMax ?? 100"
                      step="1"
                      class="slider-input"
                      :disabled="respostaEnviada || ideaParty.jaHaRespost"
                    />
                    <span class="slider-max">{{ formatNumeroCa(rangMax) }}</span>
                  </div>
                </div>

                <div class="form-actions">
                  <button
                    class="btn btn--primary btn--large"
                    :disabled="respostaEnviada || ideaParty.jaHaRespost || resposta === null || resposta === ''"
                    @click="respondre"
                  >
                    {{ respostaEnviada || ideaParty.jaHaRespost ? 'Resposta enviada' : 'Respon' }}
                  </button>
                </div>
              </div>
            </div>
          </section>

          <!-- ===== RESULTATS ===== -->
          <section v-if="mostrarResultats" class="card card--results">
            <div class="card-content">
              <header class="card-header">
                <h2 class="card-title">
                  Resultats del torn {{ formatNumeroCa(ideaParty.resultatsTorn.num_torn) }}
                </h2>
              </header>
              <div class="results-content">
                <p class="question-text">{{ ideaParty.resultatsTorn.enunciat }}</p>
                <div class="correct-answer-card">
                  <span class="correct-label">Resposta correcta</span>
                  <span class="correct-value">
                    {{ formatNumeroCa(ideaParty.resultatsTorn.resposta_correcta) }}
                    {{ ideaParty.resultatsTorn.unitat || '' }}
                  </span>
                </div>
                <div class="answers-grid">
                  <div
                    v-for="j in ideaParty.resultatsTorn.distancies"
                    :key="j.id_participant"
                    class="answer-card"
                    :class="{ exact: j.distancia === 0, top3: j.posicio && j.posicio <= 3 }"
                  >
                    <div class="answer-header">
                      <span v-if="j.posicio" class="answer-rank">#{{ j.posicio }}</span>
                      <span class="answer-name">{{ j.nom }}</span>
                      <span class="answer-symbol">{{ j.simbol }}</span>
                    </div>
                    <div class="answer-value">
                      {{ j.haRespost === false
                        ? 'Sense resposta'
                        : `${formatNumeroCa(j.valor_estimat)} ${unitatVisible}` }}
                    </div>
                    <div v-if="j.haRespost !== false" class="answer-distance">
                      Distància: {{ formatNumeroCa(j.distancia) }}
                    </div>
                    <div v-else class="answer-distance">No es mou del taulell</div>
                    <div v-if="j.teTirada" class="dice-earned">
                      🎲 +{{ j.quantitat }} tirada{{ j.quantitat > 1 ? 's' : '' }}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <!-- ===== TAULELL (SEMPRE VISIBLE) ===== -->
          <section class="card card--board">
            <header class="card-header">
              <h2 class="card-title">Taulell</h2>
              <div class="board-phase">{{ boardBadge }}</div>
            </header>

            <div class="card-content board-content">
              <div class="board-wrapper" :style="boardStyle" role="graphics-document" aria-label="Taulell serpentejant">
                <div class="snake-board">
                  <div class="board-grid" aria-hidden="true">
                    <span v-for="i in BOARD_COLS * BOARD_ROWS" :key="i"></span>
                  </div>

                  <div class="cells-layer">
                    <div
                      v-for="c in caselles"
                      :key="c.numero"
                      class="snake-cell"
                      :class="{
                        'cell--start': isStartCell(c.numero),
                        'cell--goal': isGoalCell(c.numero),
                        'cell--current': isMyCell(c.numero),
                        'cell--occupied': hasPlayers(c.numero),
                        'cell--even-row': c.filaDesDeBaix % 2 === 0,
                        'cell--special-positiu': c.tipus === 'especial' && c.sentit === 'positiu',
                        'cell--special-negatiu': c.tipus === 'especial' && c.sentit === 'negatiu'
                      }"
                      :style="cellStyle(c)"
                    >
                      <span class="cell-number">{{ c.numero }}</span>
                      <div class="cell-players">
                        <span
                          v-for="jugador in jugadorsPerCasella(c.numero)"
                          :key="jugador.id_participant"
                          class="player-token"
                          :style="{ backgroundColor: getPlayerColor(jugador.id_participant) }"
                          :class="{ moving: movingPlayers.has(jugador.id_participant) }"
                          :title="jugador.nom"
                        >
                          {{ jugador.simbol || '★' }}
                        </span>
                      </div>
                      <span v-if="isStartCell(c.numero)" class="cell-label start">INICI</span>
                      <span v-if="isGoalCell(c.numero)" class="cell-label goal">META</span>
                    </div>
                  </div>

                  <div class="arrows-layer" aria-hidden="true">
                    <div
                      v-for="f in BOARD_ROWS"
                      :key="f"
                      class="arrow-row"
                      :style="fletxaStyle(f)"
                    >
                      <span class="arrow" :class="fletxaDreta(f) ? 'right' : 'left'"></span>
                    </div>
                  </div>
                </div>
              </div>

              <div v-if="ideaParty.sala.fase === 'daus'" class="board-controls">
                <div class="dice-info">
                  <span>Les teves tirades: <strong>{{ myTirades }}</strong></span>
                  <span v-if="myDiceValue != null" class="last-dice">Darrer dau: {{ myDiceValue }}</span>
                </div>
                <button
                  v-if="ideaParty.potTirar"
                  class="btn btn--dice btn--large"
                  @click="tirarDau"
                >
                  <span class="dice-icon" :class="{ rolling: diceAnimation }">🎲</span>
                  <span>Tirar el dau</span>
                </button>
                <p v-else class="wait-message">
                  <span v-if="myTirades === 0">No tens tirades pendents</span>
                  <span v-else>Esperant altres jugadors...</span>
                </p>
              </div>

              <div v-else class="board-controls">
                <div v-if="pausaTimer" class="pausa-proxima">
                  <TimerBar :temporitzador="pausaTimer" etiqueta="Següent pregunta en" />
                </div>
                <p v-else class="wait-message">
                  <span v-if="ideaParty.sala.fase === 'pregunta'">Respon la pregunta per guanyar tirades</span>
                  <span v-else-if="ideaParty.finalitzat">La partida ha acabat</span>
                  <span v-else>Esperant inici de partida</span>
                </p>
              </div>
            </div>
          </section>

          <div v-if="errorVisible && ideaParty.error" class="alert alert--error">
            {{ ideaParty.error }}
          </div>
          </div>

          <!-- ===== REGISTRE ===== -->
          <section class="card card--register">
            <header class="card-header"><h2 class="card-title">Registre</h2></header>
            <div class="card-content register-content">
              <ul class="event-log" role="log" aria-live="polite">
                <li
                  v-for="(e, i) in ideaParty.esdeveniments"
                  :key="i"
                  :class="['event-item', eventTypeClass(e.tipus)]"
                >
                  <span class="event-icon" :data-type="e.tipus"></span>
                  <span class="event-text">
                    <strong
                      v-if="e.idJugador != null"
                      class="event-author"
                      :style="{ color: getPlayerColor(e.idJugador) }"
                    >{{ autorNom(e.idJugador) }}:</strong>
                    {{ e.text }}
                  </span>
                </li>
                <li v-if="!ideaParty.esdeveniments.length" class="event-empty">
                  El registre apareixerà aquí...
                </li>
              </ul>
            </div>
          </section>
        </main>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ==========================================================================
   VARIOBLES I CONTENIDOR
   ========================================================================== */
.idea-party-board {
  position: relative;
  min-height: 100vh;
  width: 100%;
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  align-items: center;
  background: transparent;
  overflow-x: hidden;
}

.board-bg { position: fixed; inset: 0; z-index: 0; pointer-events: none; }
.bg-gradient {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(ellipse at 20% 20%, rgba(88, 44, 148, 0.22) 0%, transparent 50%),
    radial-gradient(ellipse at 80% 80%, rgba(26, 74, 130, 0.2) 0%, transparent 50%),
    #04060e;
}
.stars { position: absolute; inset: 0; }
.star {
  position: absolute;
  width: 2px;
  height: 2px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 0 4px #fff;
  opacity: 0.3;
  animation: twinkle 10s ease-in-out infinite;
}
@keyframes twinkle {
  0%, 100% { opacity: 0.2; transform: scale(0.8); }
  50% { opacity: 1; transform: scale(1.3); }
}
.orbs { position: absolute; inset: 0; }
.orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(80px);
  opacity: 0.1;
  animation: orbFloat 25s ease-in-out infinite;
}
.orb-1 {
  width: 300px; height: 300px; top: 5%; right: -5%;
  background: radial-gradient(circle at 30% 30%, #c5a059, #8e653c);
}
.orb-2 {
  width: 250px; height: 250px; bottom: 5%; left: -5%;
  background: radial-gradient(circle at 30% 30%, #38bdf8, #1e3a5f);
  animation-delay: -12s;
}
@keyframes orbFloat {
  0%, 100% { transform: translate3d(0, 0, 0) scale(1); }
  50% { transform: translate3d(-24px, 18px, 0) scale(1.08); }
}

.room-code {
  position: absolute;
  top: var(--space-4);
  left: var(--space-4);
  z-index: 10;
  background: rgba(17, 30, 43, 0.9);
  color: var(--color-primary);
  border: 1.5px solid var(--color-primary);
  padding: 6px 16px;
  border-radius: var(--radius-pill);
  font-weight: 700;
  font-size: var(--text-sm);
  letter-spacing: 1.5px;
  box-shadow: var(--shadow-md);
}

/* ==========================================================================
   BURBUJA PRINCIPAL
   ========================================================================== */
.app-bubble {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 980px;
  margin: 0 auto;
  padding: var(--space-5) var(--space-6);
  border-radius: 24px;
  background: linear-gradient(
    145deg,
    rgba(17, 30, 43, 0.95),
    rgba(25, 16, 52, 0.9),
    rgba(13, 22, 34, 0.95)
  );
  backdrop-filter: blur(16px);
  border: 1.5px solid rgba(197, 160, 89, 0.25);
  box-shadow:
    0 24px 56px rgba(3, 6, 18, 0.5),
    0 0 40px rgba(197, 160, 89, 0.06),
    inset 0 1px 0 rgba(255, 255, 255, 0.1);
  animation: bubbleIn 0.4s cubic-bezier(0.22, 1, 0.36, 1);
}
@keyframes bubbleIn {
  0% { opacity: 0; transform: translateY(16px) scale(0.99); }
  100% { opacity: 1; transform: none; }
}
.bubble-content { width: 100%; display: flex; flex-direction: column; gap: var(--space-5); }

.bubble-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-3);
  padding-bottom: var(--space-4);
  border-bottom: 1px solid rgba(197, 160, 89, 0.15);
}
.header-left { display: flex; flex-direction: column; gap: 4px; }
.header-right { display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap; }

/* Tots els jugadors a la capçalera, un al costat de l'altre, amb la seva
   fitxa, casella, dau i tirades pendents. */
.players-strip {
  display: flex; flex-wrap: wrap; align-items: stretch;
  justify-content: flex-end; gap: var(--space-2); max-width: 100%;
}
.player-chip {
  display: flex; align-items: center; gap: var(--space-2);
  padding: 4px 10px; min-width: 0;
  background: rgba(197, 160, 89, 0.06);
  border: 1px solid rgba(197, 160, 89, 0.2);
  border-radius: var(--radius-pill);
  transition: border-color 0.2s, background-color 0.2s;
}
.player-chip--me { border-color: var(--color-primary); box-shadow: 0 0 0 1px var(--color-primary); }
.player-chip--tirant { background: rgba(251, 146, 60, 0.12); border-color: #fb923c; }
.player-chip .player-mini { width: 28px; height: 28px; min-width: 28px; font-size: 0.8rem; }
.player-chip__dades { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.player-chip__meta { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1); }
.chip-mark {
  font-size: 0.6rem; font-weight: 700; letter-spacing: 0.06em;
  color: var(--color-primary); border: 1px solid rgba(197, 160, 89, 0.4);
  border-radius: var(--radius-pill); padding: 0 4px;
}
.chip-tirades { font-size: var(--text-xs); font-weight: 700; color: #fb923c; white-space: nowrap; }

.titol {
  font-family: var(--font-serif);
  font-size: clamp(1.3rem, 3vw, 1.8rem);
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  background: linear-gradient(135deg, var(--color-text), var(--color-primary), var(--color-text));
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  margin: 0;
}
.turn-counter {
  font-family: var(--font-serif);
  font-size: var(--text-sm);
  text-align: center;
  color: var(--color-primary);
  padding: 4px 12px;
  background: rgba(197, 160, 89, 0.12);
  border: 1px solid rgba(197, 160, 89, 0.3);
  border-radius: var(--radius-pill);
}
.player-mini {
  width: 36px; height: 36px;
  border-radius: 50%;
  border: 2px solid var(--color-primary);
  display: flex; align-items: center; justify-content: center;
  font-size: 1rem;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3), inset 0 0 0 1px rgba(197, 160, 89, 0.2);
}
.player-name-mini {
  display: inline-flex; align-items: center; gap: 4px;
  font-weight: 700; color: var(--color-text); font-size: var(--text-sm);
  white-space: nowrap;
}
.position-badge {
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  background: rgba(197, 160, 89, 0.1);
  padding: 2px 10px;
  border-radius: var(--radius-pill);
  border: 1px solid rgba(197, 160, 89, 0.2);
}
.dice-mini {
  font-weight: 700;
  color: var(--color-primary);
  background: rgba(197, 160, 89, 0.15);
  padding: 4px 12px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-primary);
  transition: transform 0.2s;
}
.dice-mini.pop { animation: dicePop 0.5s cubic-bezier(0.22, 1.2, 0.36, 1); }
@keyframes dicePop {
  0% { transform: scale(0.8); }
  50% { transform: scale(1.2); }
  100% { transform: scale(1); }
}

.bubble-body { display: flex; flex-direction: column; gap: var(--space-4); width: 100%; }
.bubble-main {
  display: flex; flex-direction: column;
  gap: var(--space-4);
  width: 100%; min-width: 0;
}

/* ==========================================================================
   TARJETES
   ========================================================================== */
.card {
  width: 100%;
  background: rgba(17, 30, 43, 0.88);
  border: 1.5px solid rgba(197, 160, 89, 0.2);
  border-radius: var(--radius-lg);
  box-shadow: 0 12px 32px rgba(3, 6, 18, 0.4), inset 0 1px 0 rgba(197, 160, 89, 0.06);
  overflow: hidden;
}
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5);
  background: linear-gradient(135deg, rgba(197, 160, 89, 0.1), rgba(56, 189, 248, 0.06));
  border-bottom: 1px solid rgba(197, 160, 89, 0.15);
}
.card--question .card-header {
  flex-direction: column;
  justify-content: center;
  text-align: center;
}
.card-title {
  font-family: var(--font-serif);
  font-size: var(--text-lg);
  font-weight: 700;
  color: var(--color-text);
  margin: 0;
}
.card-subtitle { color: var(--color-text-muted); font-size: var(--text-sm); margin: 0; }
.card-content { padding: var(--space-5); }
@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
.board-phase {
  font-size: var(--text-xs);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  padding: 4px 12px;
  background: rgba(251, 146, 60, 0.15);
  border: 1px solid rgba(251, 146, 60, 0.4);
  border-radius: var(--radius-pill);
  color: #fb923c;
  animation: pulse 2s ease-in-out infinite;
}
.modalitat-badge {
  font-size: var(--text-xs);
  font-weight: 700;
  text-transform: uppercase;
  padding: 4px 12px;
  background: rgba(167, 139, 250, 0.15);
  border: 1px solid rgba(167, 139, 250, 0.4);
  border-radius: var(--radius-pill);
  color: #a78bfa;
}

/* ==========================================================================
   LOBBY
   ========================================================================== */
.players-grid {
  display: flex; flex-wrap: wrap; justify-content: center;
  gap: var(--space-3);
  margin: var(--space-4) 0;
}
.player-card {
  display: flex; flex-direction: column; align-items: center;
  gap: var(--space-2);
  padding: var(--space-3);
  min-width: 100px;
  background: rgba(197, 160, 89, 0.08);
  border: 1px solid rgba(197, 160, 89, 0.2);
  border-radius: var(--radius-md);
  transition: all 0.2s;
}
.player-card:hover {
  transform: translateY(-2px);
  border-color: var(--color-primary);
  box-shadow: 0 8px 20px rgba(197, 160, 89, 0.15);
}
.player-card.host { border-color: var(--color-primary); background: rgba(197, 160, 89, 0.12); }
.player-card.me { box-shadow: 0 0 0 2px var(--color-primary); }
.player-avatar {
  width: 44px; height: 44px;
  border-radius: 50%;
  border: 2px solid var(--color-primary);
  display: flex; align-items: center; justify-content: center;
  font-size: 1.25rem;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3), inset 0 0 0 1px rgba(197, 160, 89, 0.2);
}
.player-name { font-weight: 600; font-size: var(--text-sm); color: var(--color-text); text-align: center; }
.host-badge {
  font-size: var(--text-xs);
  font-weight: 700;
  color: var(--color-primary);
  background: rgba(197, 160, 89, 0.15);
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  text-transform: uppercase;
}

/* ==========================================================================
   PREGUNTA — mateix disseny que QuestionView.vue
   ========================================================================== */
.question-body { display: flex; flex-direction: column; gap: var(--space-4); }
.answer-slider {
  display: flex; flex-direction: column; align-items: center;
  gap: var(--space-3);
  width: 100%; max-width: 480px; margin: 0 auto;
}
.slider-value {
  color: var(--color-primary);
  font-size: 2.5rem;
  font-weight: 800;
  text-align: center;
  font-family: var(--font-serif);
  text-shadow: 0 2px 8px rgba(197, 160, 89, 0.3);
}
.slider-track { display: flex; align-items: center; gap: var(--space-3); width: 100%; }
.slider-min, .slider-max {
  color: var(--color-text-muted);
  font-weight: 700;
  font-size: var(--text-sm);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.slider-input {
  flex: 1;
  min-width: 0;
  height: 12px;
  cursor: pointer;
  accent-color: var(--color-primary);
  -webkit-appearance: none;
  appearance: none;
  background: transparent;
}
.slider-input::-webkit-slider-runnable-track {
  height: 10px;
  border-radius: var(--radius-pill);
  background: rgba(197, 160, 89, 0.5);
  border: 1px solid rgba(197, 160, 89, 0.65);
}
.slider-input::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 24px; height: 24px;
  border-radius: 50%;
  background: var(--color-primary);
  border: 2px solid var(--color-bg);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.3);
  cursor: pointer;
  margin-top: -8px;
  transition: transform 0.15s, box-shadow 0.15s;
}
.slider-input::-moz-range-track {
  height: 10px;
  border-radius: var(--radius-pill);
  background: rgba(197, 160, 89, 0.5);
  border: 1px solid rgba(197, 160, 89, 0.65);
}
.slider-input::-moz-range-thumb {
  width: 22px; height: 22px;
  border-radius: 50%;
  background: var(--color-primary);
  border: 2px solid var(--color-bg);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.3);
  cursor: pointer;
}
.slider-input::-webkit-slider-thumb:hover,
.slider-input::-moz-range-thumb:hover {
  transform: scale(1.2);
  box-shadow: 0 4px 16px rgba(197, 160, 89, 0.5);
}
.slider-input:disabled { cursor: not-allowed; opacity: 0.75; }
.slider-input:disabled::-webkit-slider-runnable-track,
.slider-input:disabled::-moz-range-track { background: rgba(197, 160, 89, 0.35); }

/* ==========================================================================
   RESULTATS
   ========================================================================== */
.question-text {
  font-size: clamp(1rem, 2vw, 1.15rem);
  font-weight: 600;
  line-height: 1.5;
  color: var(--color-text);
  text-align: center;
  margin: 0 0 var(--space-4);
}
.correct-answer-card {
  display: flex; align-items: center; justify-content: center;
  gap: var(--space-4);
  padding: var(--space-4);
  background: rgba(52, 211, 153, 0.12);
  border: 1px solid rgba(52, 211, 153, 0.3);
  border-radius: var(--radius-md);
  margin-bottom: var(--space-4);
}
.correct-label {
  font-size: var(--text-sm); font-weight: 700;
  text-transform: uppercase; letter-spacing: 0.5px;
  color: #34d399;
}
.correct-value {
  font-family: var(--font-serif);
  font-size: var(--text-xl);
  font-weight: 800;
  color: var(--color-text);
}
.answers-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: var(--space-3);
}
.answer-card {
  padding: var(--space-3);
  background: rgba(197, 160, 89, 0.06);
  border: 1px solid rgba(197, 160, 89, 0.15);
  border-radius: var(--radius-md);
  transition: all 0.2s;
}
.answer-card:hover {
  border-color: rgba(197, 160, 89, 0.4);
  transform: translateY(-2px);
}
.answer-card.exact {
  border-color: #34d399;
  background: rgba(52, 211, 153, 0.1);
  box-shadow: 0 0 0 1px rgba(52, 211, 153, 0.3);
}
.answer-card.top3 {
  border-color: var(--color-primary);
  background: rgba(197, 160, 89, 0.12);
}
.answer-header { display: flex; align-items: center; gap: var(--space-2); margin-bottom: var(--space-2); }
.answer-rank {
  width: 24px; height: 24px;
  display: flex; align-items: center; justify-content: center;
  background: var(--color-primary);
  color: var(--color-bg);
  border-radius: 50%;
  font-weight: 800;
  font-size: var(--text-xs);
  flex-shrink: 0;
}
.answer-name { flex: 1; font-weight: 600; font-size: var(--text-sm); color: var(--color-text); }
.answer-symbol { font-size: 1rem; }
.answer-value {
  font-family: var(--font-serif);
  font-size: var(--text-lg);
  font-weight: 700;
  color: var(--color-primary);
  text-align: center;
}
.answer-distance { font-size: var(--text-xs); color: var(--color-text-muted); text-align: center; }
.dice-earned {
  margin-top: var(--space-2);
  padding: 4px 8px;
  background: rgba(197, 160, 89, 0.2);
  border-radius: var(--radius-pill);
  font-size: var(--text-xs);
  font-weight: 700;
  color: var(--color-primary);
  display: inline-block;
}

/* ==========================================================================
   TAULELL SERPENT — CSS GRID, CASILLES QUADRADES I ESPAI UNIFORME
   ========================================================================== */
.board-content { padding-bottom: var(--space-4); }
.board-wrapper {
  position: relative;
  width: 100%;
  max-width: 900px;
  margin: 0 auto var(--space-5);
}
.snake-board {
  position: absolute;
  inset: 0;
  border-radius: 12px;
  background: linear-gradient(145deg, rgba(13, 22, 34, 0.95), rgba(17, 30, 43, 0.9));
  border: 2px solid rgba(197, 160, 89, 0.2);
  box-shadow: inset 0 0 60px rgba(3, 6, 18, 0.5), 0 0 40px rgba(197, 160, 89, 0.05);
}

.board-grid, .cells-layer {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-columns: repeat(var(--columnes), 1fr);
  grid-template-rows: repeat(var(--files), 1fr);
}
.board-grid { z-index: 1; pointer-events: none; }
.board-grid span { border: 1px solid rgba(197, 160, 89, 0.08); }
.cells-layer { z-index: 2; }

.snake-cell {
  position: relative;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  border: 2px solid rgba(197, 160, 89, 0.25);
  background: linear-gradient(145deg, rgba(13, 22, 34, 0.98), rgba(17, 30, 43, 0.95));
  box-shadow: inset 0 1px 0 rgba(197, 160, 89, 0.1), 0 2px 8px rgba(3, 6, 18, 0.3);
  transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.3s, border-color 0.3s;
  opacity: 0;
  animation: cellIn 0.5s cubic-bezier(0.22, 1, 0.36, 1) forwards;
  animation-delay: var(--delay, 0ms);
}
@keyframes cellIn {
  0% { opacity: 0; transform: scale(0.7); }
  100% { opacity: 1; transform: scale(1); }
}
.snake-cell:hover {
  transform: scale(1.08);
  z-index: 10;
  border-color: var(--color-primary);
  box-shadow: 0 6px 20px rgba(197, 160, 89, 0.25), inset 0 1px 0 rgba(197, 160, 89, 0.2);
}
.snake-cell.cell--even-row {
  background: linear-gradient(145deg, rgba(13, 22, 34, 0.98), rgba(17, 30, 43, 0.95));
}
.snake-cell:not(.cell--even-row) {
  background: linear-gradient(145deg, rgba(15, 25, 38, 0.98), rgba(19, 32, 45, 0.95));
}
.cell-number {
  font-size: 0.7rem;
  font-weight: 800;
  color: rgba(197, 160, 89, 0.85);
  line-height: 1;
  margin-bottom: 4px;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5);
}
.cell-players {
  display: flex; gap: 2px; flex-wrap: wrap; justify-content: center;
  max-width: 100%;
}
.player-token {
  width: 24px; height: 24px; min-width: 24px;
  border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.3);
  display: flex; align-items: center; justify-content: center;
  font-size: 0.75rem;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
  transition: transform 0.2s, box-shadow 0.2s;
  z-index: 3;
}
.player-token:hover { transform: scale(1.2); box-shadow: 0 4px 12px rgba(0, 0, 0, 0.5); }
.player-token.moving { animation: tokenMove 0.6s cubic-bezier(0.22, 1, 0.36, 1); }
@keyframes tokenMove {
  0% { transform: scale(1); }
  50% { transform: scale(1.3); }
  100% { transform: scale(1); }
}
.cell-label {
  position: absolute;
  bottom: -16px;
  left: 50%;
  transform: translateX(-50%);
  white-space: nowrap;
  font-size: 0.5rem;
  font-weight: 800;
  letter-spacing: 1px;
  padding: 2px 6px;
  border-radius: var(--radius-pill);
  z-index: 5;
}
.cell-label.start {
  background: rgba(52, 211, 153, 0.25);
  color: #34d399;
  border: 1px solid rgba(52, 211, 153, 0.5);
}
.cell-label.goal {
  background: rgba(197, 160, 89, 0.25);
  color: var(--color-primary);
  border: 1px solid rgba(197, 160, 89, 0.6);
  box-shadow: 0 0 12px rgba(197, 160, 89, 0.4);
}
.cell--start {
  border-color: rgba(52, 211, 153, 0.6);
  background: linear-gradient(145deg, rgba(52, 211, 153, 0.1), rgba(13, 22, 34, 0.98)) !important;
}
.cell--goal {
  border-color: var(--color-primary);
  background: linear-gradient(145deg, rgba(197, 160, 89, 0.15), rgba(13, 22, 34, 0.98)) !important;
  box-shadow: inset 0 1px 0 rgba(197, 160, 89, 0.2), 0 0 20px rgba(197, 160, 89, 0.15);
}
.cell--goal .cell-number { color: var(--color-primary); font-size: 0.75rem; }
.cell--current {
  border-color: var(--color-primary) !important;
  animation: currentGlow 2s ease-in-out infinite, cellIn 0.5s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
@keyframes currentGlow {
  0%, 100% {
    box-shadow: 0 0 0 3px rgba(197, 160, 89, 0.35), 0 6px 24px rgba(197, 160, 89, 0.25), inset 0 1px 0 rgba(197, 160, 89, 0.2);
  }
  50% {
    box-shadow: 0 0 0 6px rgba(197, 160, 89, 0.2), 0 8px 32px rgba(197, 160, 89, 0.35), inset 0 1px 0 rgba(197, 160, 89, 0.3);
  }
}
.cell--occupied { z-index: 3; }
.cell--special-positiu {
  border-color: rgba(52, 211, 153, 0.45);
  background: linear-gradient(145deg, rgba(52, 211, 153, 0.08), rgba(13, 22, 34, 0.96)) !important;
}
.cell--special-negatiu {
  border-color: rgba(248, 113, 113, 0.45);
  background: linear-gradient(145deg, rgba(248, 113, 113, 0.08), rgba(13, 22, 34, 0.96)) !important;
}

.arrows-layer { position: absolute; inset: 0; z-index: 1; pointer-events: none; }
.arrow-row {
  position: absolute;
  left: 0; right: 0;
  height: calc(100% / var(--files));
  display: flex; align-items: center; justify-content: center;
  transform: translateY(-50%);
  opacity: 0.4;
}
.arrow { width: 0; height: 0; border: 12px solid transparent; }
.arrow.right { border-left-color: var(--color-primary); margin-left: -24px; }
.arrow.left { border-right-color: var(--color-primary); margin-right: -24px; }

.board-controls {
  display: flex; flex-direction: column; align-items: center;
  gap: var(--space-3);
  margin-top: var(--space-2);
  padding: var(--space-3);
  background: rgba(197, 160, 89, 0.05);
  border: 1px solid rgba(197, 160, 89, 0.1);
  border-radius: var(--radius-md);
  width: 100%; max-width: 480px;
  margin-left: auto; margin-right: auto;
}
.dice-info {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: center;
  gap: var(--space-4);
  font-size: var(--text-sm);
  color: var(--color-text-muted);
}
.dice-info strong {
  color: var(--color-primary);
  font-family: var(--font-serif);
  font-size: var(--text-lg);
}
.last-dice {
  background: rgba(197, 160, 89, 0.15);
  color: var(--color-primary);
  padding: 4px 12px;
  border-radius: var(--radius-pill);
  border: 1px solid rgba(197, 160, 89, 0.3);
  font-weight: 700;
}
.wait-message {
  text-align: center;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  padding: var(--space-2);
}
.pausa-proxima {
  width: 100%;
  max-width: 320px;
  margin-inline: auto;
}

/* ==========================================================================
   BOTONS I ALERTES
   ========================================================================== */
.btn {
  display: inline-flex; align-items: center; justify-content: center;
  gap: var(--space-2);
  min-height: 52px;
  padding: 14px 32px;
  border-radius: var(--radius-pill);
  font-weight: 700;
  letter-spacing: 0.5px;
  text-transform: uppercase;
  font-size: var(--text-sm);
  cursor: pointer;
  border: none;
  transition: all var(--transition-fast);
  white-space: nowrap;
}
.btn:focus-visible { outline: 2px solid var(--color-primary-hover); outline-offset: 3px; }
.btn:active:not(:disabled) { transform: scale(0.97); }
.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
  transform: none !important;
  box-shadow: none !important;
}
.btn--primary {
  background: linear-gradient(135deg, var(--color-action), #1e2d25);
  color: var(--color-text);
  border: 1.5px solid var(--color-primary);
  box-shadow: 0 4px 16px rgba(197, 160, 89, 0.2);
}
.btn--primary:hover:not(:disabled) {
  background: linear-gradient(135deg, var(--color-primary), var(--color-primary-hover));
  color: var(--color-bg);
  transform: translateY(-2px);
  box-shadow: 0 8px 24px rgba(197, 160, 89, 0.35);
}
.btn--secondary {
  background: transparent;
  color: var(--color-primary);
  border: 1.5px solid var(--color-primary);
}
.btn--secondary:hover:not(:disabled) {
  background: rgba(197, 160, 89, 0.12);
  border-color: var(--color-primary-hover);
  color: var(--color-primary-hover);
  transform: translateY(-2px);
}
.btn--large { min-height: 56px; padding: 16px 40px; font-size: var(--text-base); }
/* Sortida ràpida des de qualsevol moment del taulell, al costat de la
   informació de tots els jugadors. */
.btn--exit {
  min-height: 34px;
  padding: 6px 16px;
  font-size: var(--text-xs);
  letter-spacing: 0.06em;
  align-self: flex-start;
  background: rgba(197, 160, 89, 0.08);
  color: var(--color-text);
  border: 1px solid rgba(197, 160, 89, 0.35);
}
.btn--exit:hover:not(:disabled) {
  background: rgba(197, 160, 89, 0.18);
  border-color: var(--color-primary);
}
.btn--dice {
  background: linear-gradient(135deg, #c5a059, #d8b774);
  color: var(--color-bg);
  border: 1.5px solid var(--color-primary-hover);
}
.btn--dice:hover:not(:disabled) {
  background: linear-gradient(135deg, var(--color-primary-hover), #e8c58a);
  box-shadow: 0 10px 30px rgba(197, 160, 89, 0.4);
}
.btn--dice .dice-icon { font-size: 1.3em; transition: transform 0.1s; }
.btn--dice .dice-icon.rolling { animation: diceRoll 0.6s ease-in-out; }
@keyframes diceRoll {
  0% { transform: rotate(0deg) scale(1); }
  25% { transform: rotate(-15deg) scale(1.1); }
  50% { transform: rotate(15deg) scale(1.1); }
  75% { transform: rotate(-10deg) scale(1.05); }
  100% { transform: rotate(0deg) scale(1); }
}
.form-actions {
  display: flex; gap: var(--space-3); flex-wrap: wrap; justify-content: center;
  width: 100%; max-width: 480px; margin: 0 auto;
}
.alert {
  width: 100%; max-width: 640px;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  font-weight: 600;
  animation: alertIn 0.3s ease-out;
  margin: 0 auto;
}
@keyframes alertIn {
  0% { opacity: 0; transform: translateY(-8px); }
  100% { opacity: 1; transform: none; }
}
.alert--error {
  background: rgba(201, 74, 74, 0.15);
  border: 1px solid rgba(201, 74, 74, 0.4);
  color: #fca5a5;
}

/* ==========================================================================
   REGISTRE
   ========================================================================== */
.register-content { padding-bottom: var(--space-2); }
.event-log {
  list-style: none; padding: 0; margin: 0;
  display: flex; flex-direction: column; gap: var(--space-2);
}
.event-item {
  display: flex; align-items: flex-start; gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  background: rgba(197, 160, 89, 0.05);
  border: 1px solid rgba(197, 160, 89, 0.1);
  border-left: 3px solid transparent;
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  animation: slideIn 0.3s ease-out;
}
@keyframes slideIn {
  0% { opacity: 0; transform: translateX(-10px); }
  100% { opacity: 1; transform: none; }
}
.event-icon {
  width: 20px; height: 20px; min-width: 20px;
  border-radius: 5px;
  display: flex; align-items: center; justify-content: center;
  font-size: 0.7rem;
  flex-shrink: 0;
}
.event-icon[data-type="sala"] { background: rgba(56, 189, 248, 0.2); color: #38bdf8; }
.event-icon[data-type="partida"] { background: rgba(197, 160, 89, 0.2); color: var(--color-primary); }
.event-icon[data-type="pregunta"] { background: rgba(167, 139, 250, 0.2); color: #a78bfa; }
.event-icon[data-type="dau"] { background: rgba(251, 146, 60, 0.2); color: #fb923c; }
.event-icon[data-type="resposta"] { background: rgba(56, 189, 248, 0.2); color: #38bdf8; }
.event-icon[data-type="moviment"] { background: rgba(52, 211, 153, 0.2); color: #34d399; }
.event-icon[data-type="efecte"] { background: rgba(244, 114, 182, 0.2); color: #f472b6; }
.event-icon[data-type="final"] { background: rgba(197, 160, 89, 0.3); color: var(--color-primary-hover); }
.event-text { flex: 1; color: var(--color-text); line-height: 1.4; }
.event-author { margin-right: 4px; }

/* ==========================================================================
   RESPONSIVE
   ========================================================================== */
@media (min-width: 1025px) {
  .app-bubble { max-width: 1240px; }
  .bubble-body {
    display: grid;
    grid-template-columns: minmax(240px, 300px) minmax(0, 1fr);
    gap: var(--space-4);
    align-items: start;
  }
  .bubble-main { grid-column: 2; grid-row: 1; }
  .card--register { grid-column: 1; grid-row: 1; }
}
@media (max-width: 1024px) {
  .board-wrapper { max-width: 100%; }
}
@media (max-width: 768px) {
  .idea-party-board { padding: var(--space-3) var(--space-2); }
  .app-bubble { border-radius: 18px; padding: var(--space-4); }
  .room-code { position: static; margin-bottom: var(--space-3); align-self: center; }
  .bubble-header { flex-direction: column; gap: var(--space-3); text-align: center; }
  .header-right, .players-strip { justify-content: center; }
  .titol { font-size: 1.3rem; }
  .cell-number { font-size: 0.55rem; }
  .player-token { width: 20px; height: 20px; min-width: 20px; font-size: 0.65rem; }
  .form-actions { flex-direction: column; }
  .btn { width: 100%; }
  .answers-grid { grid-template-columns: 1fr; }
}
@media (max-width: 480px) {
  .idea-party-board { padding: var(--space-2); }
  .app-bubble { border-radius: 14px; padding: var(--space-3); }
  .card-content { padding: var(--space-3); }
  .slider-value { font-size: 1.8rem; }
  .btn { min-height: 48px; padding: 12px 24px; font-size: var(--text-xs); }
  .cell-number { font-size: 0.5rem; margin-bottom: 2px; }
  .player-token { width: 16px; height: 16px; min-width: 16px; font-size: 0.5rem; border-width: 1px; }
  .arrow { border-width: 8px; }
}

@media (prefers-reduced-motion: reduce) {
  .snake-cell, .player-token, .btn, .dice-mini, .orb {
    animation: none !important;
    transition: none !important;
  }
  .snake-cell { opacity: 1; transform: none; }
}
</style>
