import { ref, readonly } from 'vue'

/**
 * Sistema global de notificacions Toast (estat únic compartit).
 *
 * Semàntica de `duration` i `persistent`:
 * - `persistent: true`: la notificació roman visible fins que l'usuari la tanca
 *   manualment (`dismiss(id)`) o es neteja el sistema (`clear()`). `duration` s'ignora.
 * - `persistent: false` (per defecte): es tanca automàticament després de `duration` ms
 *   (4000 ms per defecte). Si `duration <= 0` o `duration === Infinity`, es tracta com a
 *   persistent.
 * - El temporitzador d'autocierre comença només quan la notificació passa a ser visible
 *   (mai mentre espera a la cua).
 */

export const TOAST_TYPES = Object.freeze(['success', 'error', 'warning', 'info'])
export const DEFAULT_DURATION = 4000
export const MAX_VISIBLE = 4
export const MAX_QUEUE = 20
export const MAX_DEDUP_RECORDS = 100

const visible = ref([])
const queue = ref([])

// Map<id, { timeoutId, startedAt, remainingMs }>
const timers = new Map()
// Registre acotat d'esdeveniments ja processats (per evitar duplicats en reconnexions)
const processedEvents = new Set()

let sequence = 0

function nextId() {
  sequence += 1
  return `toast-${Date.now()}-${sequence}`
}

function normalizeType(type) {
  return TOAST_TYPES.includes(type) ? type : 'info'
}

/**
 * Converteix missatges tècnics o sensibles en textos comprensibles en català.
 * No exposa mai consultes SQL, traces, tokens ni detalls interns.
 */
export function sanitizeErrorMessage(raw, fallback = "S'ha produït un error inesperat. Torna-ho a provar.") {
  if (!raw) return fallback

  const text = (raw instanceof Error ? raw.message : String(raw)).trim()
  if (!text) return fallback

  const lower = text.toLowerCase()

  // Errors de xarxa del navegador
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('network request failed') ||
    lower.includes('err_connection')
  ) {
    return "No s'ha pogut connectar amb el servidor. Comprova la connexió."
  }

  if (lower.includes('abort') || lower.includes('timeout')) {
    return 'La petició ha trigat massa temps. Torna-ho a provar.'
  }

  // Filtra possibles traces, SQL, codis interns o tokens
  const looksSensitive =
    /\b(select|insert|update|delete|drop|alter|from|where)\b.*\b(from|into|table|set|where)\b/i.test(text) ||
    /\b(er_[a-z_]+|sqlstate|errno|econnrefused|enotfound|etimedout|syntaxerror|typeerror|referenceerror)\b/i.test(text) ||
    /at\s+\S+\s+\(.*:\d+:\d+\)/.test(text) ||
    /x-admin-token|x-rejoin-token|authorization|bearer\s+[a-z0-9._-]+/i.test(text)

  if (looksSensitive) {
    return fallback
  }

  // Limita longitud extrema
  return text.length > 260 ? `${text.slice(0, 257)}…` : text
}

function clearTimer(id) {
  const entry = timers.get(id)
  if (entry?.timeoutId != null) {
    clearTimeout(entry.timeoutId)
  }
  timers.delete(id)
}

function startTimer(toast) {
  clearTimer(toast.id)
  if (toast.persistent) return

  const duration = toast.duration
  const startedAt = Date.now()
  const timeoutId = setTimeout(() => {
    dismiss(toast.id)
  }, duration)

  timers.set(toast.id, {
    timeoutId,
    startedAt,
    remainingMs: duration,
  })
}

function promoteFromQueue() {
  while (visible.value.length < MAX_VISIBLE && queue.value.length > 0) {
    const next = queue.value.shift()
    visible.value.push(next)
    startTimer(next)
  }
}

function buildToast(type, message, options = {}) {
  const safeType = normalizeType(type)
  const cleanMessage =
    safeType === 'error'
      ? sanitizeErrorMessage(message)
      : String(message ?? '').trim()

  const rawDuration = options.duration
  const isPersistent =
    Boolean(options.persistent) ||
    rawDuration === 0 ||
    rawDuration === Infinity

  const duration = isPersistent
    ? 0
    : Number.isFinite(rawDuration) && rawDuration > 0
      ? Number(rawDuration)
      : DEFAULT_DURATION

  return {
    id: options.id ? String(options.id) : nextId(),
    type: safeType,
    title: options.title ? String(options.title).trim() : '',
    message: cleanMessage || (safeType === 'error' ? "S'ha produït un error." : ''),
    duration,
    persistent: isPersistent,
    paused: false,
    createdAt: Date.now(),
  }
}

function add(type, message, options = {}) {
  // Deduplicació d'esdeveniments amb identificador de correlació
  if (options.eventId) {
    if (hasProcessedEvent(options.eventId)) {
      return options.id ? String(options.id) : null
    }
    markEventProcessed(options.eventId)
  }

  const toast = buildToast(type, message, options)
  if (!toast.message) return null

  // Deduplicació per id: si ja existeix a visibles o a la cua, l'actualitzem sense duplicar
  const existingVisibleIdx = visible.value.findIndex((t) => t.id === toast.id)
  if (existingVisibleIdx !== -1) {
    const wasPaused = visible.value[existingVisibleIdx].paused
    visible.value[existingVisibleIdx] = {
      ...visible.value[existingVisibleIdx],
      ...toast,
      paused: wasPaused,
    }
    if (!wasPaused) {
      startTimer(visible.value[existingVisibleIdx])
    } else {
      clearTimer(toast.id)
      if (!toast.persistent) {
        timers.set(toast.id, {
          timeoutId: null,
          startedAt: Date.now(),
          remainingMs: toast.duration,
        })
      }
    }
    return toast.id
  }

  const existingQueueIdx = queue.value.findIndex((t) => t.id === toast.id)
  if (existingQueueIdx !== -1) {
    queue.value[existingQueueIdx] = {
      ...queue.value[existingQueueIdx],
      ...toast,
    }
    return toast.id
  }

  if (visible.value.length < MAX_VISIBLE) {
    visible.value.push(toast)
    startTimer(toast)
  } else {
    // Política de cua acotada: mai descartem silenciosament notificacions persistents
    if (queue.value.length >= MAX_QUEUE) {
      const oldestNonPersistentIdx = queue.value.findIndex((t) => !t.persistent)
      if (oldestNonPersistentIdx !== -1) {
        queue.value.splice(oldestNonPersistentIdx, 1)
      }
    }
    queue.value.push(toast)
  }

  return toast.id
}

export function dismiss(id) {
  if (!id) return
  clearTimer(id)

  const vIdx = visible.value.findIndex((t) => t.id === id)
  if (vIdx !== -1) {
    visible.value.splice(vIdx, 1)
    promoteFromQueue()
    return
  }

  const qIdx = queue.value.findIndex((t) => t.id === id)
  if (qIdx !== -1) {
    queue.value.splice(qIdx, 1)
  }
}

export function pause(id) {
  const toast = visible.value.find((t) => t.id === id)
  if (!toast || toast.persistent || toast.paused) return

  const entry = timers.get(id)
  if (entry) {
    if (entry.timeoutId != null) {
      clearTimeout(entry.timeoutId)
    }
    const elapsed = Math.max(0, Date.now() - entry.startedAt)
    const remainingMs = Math.max(50, entry.remainingMs - elapsed)
    timers.set(id, {
      timeoutId: null,
      startedAt: Date.now(),
      remainingMs,
    })
  }
  toast.paused = true
}

export function resume(id) {
  const toast = visible.value.find((t) => t.id === id)
  if (!toast || toast.persistent || !toast.paused) return

  toast.paused = false
  const entry = timers.get(id)
  const remainingMs = entry?.remainingMs ?? toast.duration

  const timeoutId = setTimeout(() => {
    dismiss(id)
  }, remainingMs)

  timers.set(id, {
    timeoutId,
    startedAt: Date.now(),
    remainingMs,
  })
}

export function clear() {
  for (const id of [...timers.keys()]) {
    clearTimer(id)
  }
  visible.value = []
  queue.value = []
}

export function hasProcessedEvent(eventId) {
  return Boolean(eventId) && processedEvents.has(String(eventId))
}

export function markEventProcessed(eventId) {
  if (!eventId) return
  const key = String(eventId)
  if (processedEvents.has(key)) return
  if (processedEvents.size >= MAX_DEDUP_RECORDS) {
    const oldest = processedEvents.values().next().value
    if (oldest !== undefined) processedEvents.delete(oldest)
  }
  processedEvents.add(key)
}

export function resetProcessedEvents() {
  processedEvents.clear()
}

export const notify = Object.freeze({
  success: (message, options) => add('success', message, options),
  error: (message, options) => add('error', message, options),
  warning: (message, options) => add('warning', message, options),
  info: (message, options) => add('info', message, options),
  dismiss,
  pause,
  resume,
  clear,
  hasProcessedEvent,
  markEventProcessed,
  resetProcessedEvents,
})

export function useNotification() {
  return {
    toasts: readonly(visible),
    queuedCount: readonly(queue),
    notify,
    dismiss,
    pause,
    resume,
    clear,
  }
}
