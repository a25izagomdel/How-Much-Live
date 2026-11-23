import { API_BASE } from '../config'

const ADMIN_TOKEN_KEY = 'howmuch:admin-token'
const DEFAULT_DEV_TOKEN = import.meta.env.VITE_ADMIN_TOKEN || 'dev-admin-token'

export function getAdminToken() {
  return sessionStorage.getItem(ADMIN_TOKEN_KEY) || DEFAULT_DEV_TOKEN
}

export function setAdminToken(token) {
  const clean = String(token || '').trim()
  if (clean) {
    sessionStorage.setItem(ADMIN_TOKEN_KEY, clean)
  } else {
    sessionStorage.removeItem(ADMIN_TOKEN_KEY)
  }
}

function adminHeaders(extra = {}) {
  return {
    'x-admin-token': getAdminToken(),
    ...extra,
  }
}

async function parseResponse(res) {
  const text = await res.text()
  let body = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = null
  }

  if (!res.ok) {
    const message =
      body?.error ||
      body?.errors?.[0]?.message ||
      `Error HTTP ${res.status}`
    const error = new Error(message)
    error.status = res.status
    error.details = Array.isArray(body?.details)
      ? body.details
      : Array.isArray(body?.errors)
        ? body.errors.map((e) => e.message).filter(Boolean)
        : null
    throw error
  }

  return body
}

// ---------- CATEGORÍAS ----------

export async function fetchCategories() {
  const res = await fetch(`${API_BASE}/categoria`)
  return parseResponse(res)
}

export async function createCategory(payload) {
  const res = await fetch(`${API_BASE}/categories`, {
    method: 'POST',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  })
  return parseResponse(res)
}

export async function updateCategory(id, payload) {
  const res = await fetch(`${API_BASE}/categories/${id}`, {
    method: 'PUT',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  })
  return parseResponse(res)
}

export async function deleteCategory(id) {
  const res = await fetch(`${API_BASE}/categories/${id}`, {
    method: 'DELETE',
    headers: adminHeaders(),
  })
  return parseResponse(res)
}

// ---------- PREGUNTAS ----------

export async function fetchQuestionsAdmin() {
  // Usa /preguntas/exportar para obtener también resposta_correcta (requiere x-admin-token).
  const res = await fetch(`${API_BASE}/preguntas/exportar`, {
    headers: adminHeaders(),
  })
  const data = await parseResponse(res)
  return Array.isArray(data?.preguntes) ? data.preguntes : []
}

export async function createQuestion(payload) {
  const res = await fetch(`${API_BASE}/preguntas`, {
    method: 'POST',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  })
  return parseResponse(res)
}

export async function updateQuestion(id, payload) {
  const res = await fetch(`${API_BASE}/preguntas/${id}`, {
    method: 'PUT',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  })
  return parseResponse(res)
}

export async function deleteQuestion(id) {
  const res = await fetch(`${API_BASE}/preguntas/${id}`, {
    method: 'DELETE',
    headers: adminHeaders(),
  })
  return parseResponse(res)
}

export async function importQuestionsJson(payload) {
  const res = await fetch(`${API_BASE}/preguntas/importar-json`, {
    method: 'POST',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  })
  return parseResponse(res)
}

export async function downloadQuestionsCsv() {
  const res = await fetch(`${API_BASE}/preguntas/exportar-csv`, {
    headers: adminHeaders(),
  })
  if (!res.ok) {
    await parseResponse(res)
  }
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'Preguntes_HowMuchLive.csv'
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
