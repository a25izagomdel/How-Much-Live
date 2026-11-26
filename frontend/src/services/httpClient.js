import { notify, sanitizeErrorMessage } from '../composables/useNotification.js'

/**
 * Client HTTP centralitzat sobre `fetch` amb gestió d'errors integrada amb Toast.
 *
 * Per evitar duplicats entre aquesta capa i els components:
 * - Per defecte (`notifyError: true`), un error HTTP o de xarxa mostra un únic Toast
 *   i marca l'error llançat amb `error.notified = true`.
 * - Si un formulari o component ja gestiona l'error (p. ex. amb una alerta en línia
 *   o un missatge específic), passa `{ notifyError: false }`.
 */
export async function apiFetch(url, options = {}) {
  const {
    notifyError = true,
    errorTitle = '',
    errorId = null,
    parseJson = true,
    ...fetchOptions
  } = options

  const method = String(fetchOptions.method || 'GET').toUpperCase()
  let response

  try {
    response = await fetch(url, fetchOptions)
  } catch (networkErr) {
    const message = sanitizeErrorMessage(
      networkErr,
      "No s'ha pogut connectar amb el servidor. Comprova la connexió."
    )
    const err = new Error(message)
    err.status = 0
    err.isNetworkError = true

    if (notifyError) {
      notify.error(message, {
        title: errorTitle || 'Error de connexió',
        id: errorId || `http-net:${method}:${url}`,
      })
      err.notified = true
    }

    throw err
  }

  if (!parseJson) {
    if (!response.ok) {
      const err = await buildHttpError(response, method, url, notifyError, errorTitle, errorId)
      throw err
    }
    return response
  }

  const text = await response.text()
  let body = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = null
  }

  if (!response.ok) {
    const rawMessage =
      body?.error ||
      body?.errors?.[0]?.message ||
      fallbackMessageByStatus(response.status)

    const message = sanitizeErrorMessage(rawMessage, fallbackMessageByStatus(response.status))
    const err = new Error(message)
    err.status = response.status
    err.details = Array.isArray(body?.details)
      ? body.details
      : Array.isArray(body?.errors)
        ? body.errors.map((e) => e.message).filter(Boolean)
        : null

    if (notifyError) {
      notify.error(message, {
        title: errorTitle || undefined,
        id: errorId || `http:${method}:${url}:${response.status}`,
      })
      err.notified = true
    }

    throw err
  }

  return body
}

async function buildHttpError(response, method, url, notifyError, errorTitle, errorId) {
  let body = null
  try {
    const text = await response.text()
    body = text ? JSON.parse(text) : null
  } catch {
    body = null
  }

  const rawMessage =
    body?.error ||
    body?.errors?.[0]?.message ||
    fallbackMessageByStatus(response.status)

  const message = sanitizeErrorMessage(rawMessage, fallbackMessageByStatus(response.status))
  const err = new Error(message)
  err.status = response.status

  if (notifyError) {
    notify.error(message, {
      title: errorTitle || undefined,
      id: errorId || `http:${method}:${url}:${response.status}`,
    })
    err.notified = true
  }

  return err
}

function fallbackMessageByStatus(status) {
  if (status === 400) return 'Les dades enviades no són vàlides.'
  if (status === 401 || status === 403) return 'No tens permisos per fer aquesta acció.'
  if (status === 404) return 'No s\'ha trobat el recurs sol·licitat.'
  if (status === 409) return 'Aquesta acció entra en conflicte amb l\'estat actual.'
  if (status >= 500) return 'Error intern del servidor. Torna-ho a provar més tard.'
  return `Error en la petició (codi ${status}).`
}
