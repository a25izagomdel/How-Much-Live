import { API_BASE } from '../config'
import { apiFetch } from './httpClient'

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

// ---------- CATEGORIES ----------

export async function fetchCategories() {
  return apiFetch(`${API_BASE}/categoria`, { notifyError: false })
}

export async function createCategory(payload) {
  return apiFetch(`${API_BASE}/categories`, {
    method: 'POST',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
    notifyError: false,
  })
}

export async function updateCategory(id, payload) {
  return apiFetch(`${API_BASE}/categories/${id}`, {
    method: 'PUT',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
    notifyError: false,
  })
}

export async function deleteCategory(id) {
  return apiFetch(`${API_BASE}/categories/${id}`, {
    method: 'DELETE',
    headers: adminHeaders(),
    notifyError: false,
  })
}

// ---------- PREGUNTES ----------

export async function fetchQuestionsAdmin() {
  // Fa servir /preguntas/exportar per obtenir també resposta_correcta (requereix x-admin-token).
  const data = await apiFetch(`${API_BASE}/preguntas/exportar`, {
    headers: adminHeaders(),
    notifyError: false,
  })
  return Array.isArray(data?.preguntes) ? data.preguntes : []
}

export async function createQuestion(payload) {
  return apiFetch(`${API_BASE}/preguntas`, {
    method: 'POST',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
    notifyError: false,
  })
}

export async function updateQuestion(id, payload) {
  return apiFetch(`${API_BASE}/preguntas/${id}`, {
    method: 'PUT',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
    notifyError: false,
  })
}

export async function deleteQuestion(id) {
  return apiFetch(`${API_BASE}/preguntas/${id}`, {
    method: 'DELETE',
    headers: adminHeaders(),
    notifyError: false,
  })
}

export async function importQuestionsJson(payload) {
  return apiFetch(`${API_BASE}/preguntas/importar-json`, {
    method: 'POST',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
    notifyError: false,
  })
}

export async function downloadQuestionsCsv() {
  const res = await apiFetch(`${API_BASE}/preguntas/exportar-csv`, {
    headers: adminHeaders(),
    parseJson: false,
    notifyError: false,
  })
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
