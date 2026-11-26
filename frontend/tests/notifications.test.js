import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'

import {
  useNotification,
  notify,
  sanitizeErrorMessage,
  DEFAULT_DURATION,
  MAX_VISIBLE,
  MAX_QUEUE,
} from '../src/composables/useNotification.js'
import { apiFetch } from '../src/services/httpClient.js'

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

describe('Sistema global de notificacions Toast', () => {
  beforeEach(() => {
    notify.clear()
    notify.resetProcessedEvents()
  })

  afterEach(() => {
    notify.clear()
    notify.resetProcessedEvents()
  })

  it('crea els quatre tipus (success, error, warning, info) amb títol opcional', () => {
    const { toasts } = useNotification()

    const id1 = notify.success('Usuari creat correctament')
    const id2 = notify.error("No s'ha pogut desar", { title: 'Error de desat' })
    const id3 = notify.warning('Hi ha camps pendents')
    const id4 = notify.info('Hi ha una actualització disponible', { title: 'Novetat' })

    assert.equal(toasts.value.length, 4)
    assert.deepEqual(
      toasts.value.map((t) => ({ id: t.id, type: t.type, title: t.title, message: t.message })),
      [
        { id: id1, type: 'success', title: '', message: 'Usuari creat correctament' },
        { id: id2, type: 'error', title: 'Error de desat', message: "No s'ha pogut desar" },
        { id: id3, type: 'warning', title: '', message: 'Hi ha camps pendents' },
        { id: id4, type: 'info', title: 'Novetat', message: 'Hi ha una actualització disponible' },
      ]
    )
    assert.equal(toasts.value[0].duration, DEFAULT_DURATION)
    assert.equal(toasts.value[0].persistent, false)
  })

  it('comparteix un únic estat entre múltiples crides a useNotification()', () => {
    const a = useNotification()
    const b = useNotification()

    const id = a.notify.info('Estat compartit')
    assert.equal(b.toasts.value.length, 1)
    assert.equal(b.toasts.value[0].id, id)

    b.dismiss(id)
    assert.equal(a.toasts.value.length, 0)
  })

  it('tanca automàticament amb durada personalitzada', async () => {
    const { toasts } = useNotification()
    notify.success('Temporal', { duration: 60 })

    assert.equal(toasts.value.length, 1)
    await delay(110)
    assert.equal(toasts.value.length, 0)
  })

  it('manté les notificacions persistents (persistent: true i duration: 0) fins al tancament manual', async () => {
    const { toasts } = useNotification()
    const id1 = notify.warning('Persistent explícit', { persistent: true, duration: 40 })
    const id2 = notify.info('Persistent per durada 0', { duration: 0 })

    await delay(100)
    assert.equal(toasts.value.length, 2)
    assert.equal(toasts.value[0].persistent, true)
    assert.equal(toasts.value[1].persistent, true)

    notify.dismiss(id1)
    assert.equal(toasts.value.length, 1)
    notify.dismiss(id2)
    assert.equal(toasts.value.length, 0)
  })

  it('pausa i reprèn el temporitzador conservant el temps restant', async () => {
    const { toasts } = useNotification()
    const id = notify.info('Pausable', { duration: 120 })

    await delay(40)
    notify.pause(id)
    assert.equal(toasts.value[0].paused, true)

    // Mentre està pausat no s'ha de tancar encara que superi els 120 ms originals
    await delay(140)
    assert.equal(toasts.value.length, 1)

    notify.resume(id)
    assert.equal(toasts.value[0].paused, false)

    await delay(130)
    assert.equal(toasts.value.length, 0)
  })

  it('apila fins a MAX_VISIBLE, encua la resta i arrenca el temporitzador només en mostrar-se', async () => {
    const { toasts, queuedCount } = useNotification()
    const ids = []

    for (let i = 0; i < MAX_VISIBLE; i++) {
      ids.push(notify.info(`Visible ${i}`, { persistent: true }))
    }

    // Aquesta entra a la cua amb durada molt curta: no ha d'expirar mentre és a la cua
    const queuedId = notify.success('A la cua', { duration: 80 })
    assert.equal(toasts.value.length, MAX_VISIBLE)
    assert.equal(queuedCount.value.length, 1)

    await delay(120)
    // Encara ha d'estar intacta a la cua!
    assert.equal(queuedCount.value.length, 1)

    // Alliberem un espai: ara es promociona i comença el seu temporitzador
    notify.dismiss(ids[0])
    assert.equal(toasts.value.length, MAX_VISIBLE)
    assert.equal(queuedCount.value.length, 0)
    assert.ok(toasts.value.some((t) => t.id === queuedId))

    await delay(130)
    assert.ok(!toasts.value.some((t) => t.id === queuedId))
  })

  it('no descarta silenciosament notificacions persistents quan la cua s\'omple', () => {
    const { queuedCount } = useNotification()

    for (let i = 0; i < MAX_VISIBLE; i++) {
      notify.info(`Vis ${i}`, { persistent: true })
    }

    const persistentQueuedId = notify.error('Crític persistent', { persistent: true })
    for (let i = 0; i < MAX_QUEUE + 5; i++) {
      notify.info(`Temporal ${i}`, { duration: 4000 })
    }

    assert.ok(
      queuedCount.value.some((t) => t.id === persistentQueuedId),
      'La notificació persistent encuada no s\'ha de descartar mai'
    )
  })

  it('deduplica per identificador i per eventId de correlació', () => {
    const { toasts } = useNotification()

    const first = notify.success('Primer text', { id: 'partida-actualitzada' })
    const second = notify.success('Text actualitzat', {
      id: 'partida-actualitzada',
      title: 'Partida actualitzada',
    })

    assert.equal(first, second)
    assert.equal(toasts.value.length, 1)
    assert.equal(toasts.value[0].message, 'Text actualitzat')
    assert.equal(toasts.value[0].title, 'Partida actualitzada')

    // Deduplicació per eventId (p. ex. reconnexions WS)
    notify.info('Nova partida', { eventId: 'NEW_GAME:ABCD' })
    notify.info('Nova partida', { eventId: 'NEW_GAME:ABCD' })
    assert.equal(toasts.value.length, 2)
  })

  it('neteja notificacions i temporitzadors amb clear() (tancament de sessió)', async () => {
    const { toasts, queuedCount } = useNotification()
    for (let i = 0; i < MAX_VISIBLE + 2; i++) {
      notify.info(`Msg ${i}`, { duration: 200 })
    }

    assert.equal(toasts.value.length, MAX_VISIBLE)
    assert.equal(queuedCount.value.length, 2)

    notify.clear()
    assert.equal(toasts.value.length, 0)
    assert.equal(queuedCount.value.length, 0)
    await delay(250)
    assert.equal(toasts.value.length, 0)
  })

  it('sanetitza errors tècnics, SQL i xarxa en missatges comprensibles en català', () => {
    assert.equal(
      sanitizeErrorMessage(new TypeError('Failed to fetch')),
      "No s'ha pogut connectar amb el servidor. Comprova la connexió."
    )
    assert.equal(
      sanitizeErrorMessage('SELECT * FROM PARTICIPANTS WHERE rejoin_token = "abc"'),
      "S'ha produït un error inesperat. Torna-ho a provar."
    )
    assert.equal(
      sanitizeErrorMessage('ER_DUP_ENTRY: Duplicate entry for key uq_test'),
      "S'ha produït un error inesperat. Torna-ho a provar."
    )
    assert.equal(
      sanitizeErrorMessage('La sala no existeix'),
      'La sala no existeix'
    )
  })
})

describe('Integració httpClient (apiFetch) i absència de duplicats', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    notify.clear()
    notify.resetProcessedEvents()
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
    notify.clear()
    notify.resetProcessedEvents()
  })

  it('notifica automàticament errors HTTP i marca error.notified = true per evitar duplicats', async () => {
    const { toasts } = useNotification()
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ error: 'La sala no existeix' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      })

    let caught = null
    try {
      await apiFetch('/api/rooms/XXXX')
    } catch (err) {
      caught = err
    }

    assert.ok(caught)
    assert.equal(caught.status, 404)
    assert.equal(caught.notified, true)
    assert.equal(toasts.value.length, 1)
    assert.equal(toasts.value[0].type, 'error')
    assert.equal(toasts.value[0].message, 'La sala no existeix')

    // Un component que comprova !err.notified no duplica el toast
    if (!caught.notified) {
      notify.error(caught.message)
    }
    assert.equal(toasts.value.length, 1)
  })

  it('permet desactivar la notificació global amb notifyError: false', async () => {
    const { toasts } = useNotification()
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ error: 'Camp invàlid' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })

    let caught = null
    try {
      await apiFetch('/api/categories', { method: 'POST', notifyError: false })
    } catch (err) {
      caught = err
    }

    assert.ok(caught)
    assert.equal(caught.notified, undefined)
    assert.equal(toasts.value.length, 0)
  })
})
