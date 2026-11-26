// Detecció automàtica del joc a partir del codi de sala.
// Les bases són paràmetres (les aporta HomeView des de src/config.js) perquè
// aquesta funció es pugui provar amb un fetch fals, sense Vite ni serveis.

const CODI_SALA = /^[A-Z0-9]{4}$/

const crearError = (missatge, codi) => {
  const error = new Error(missatge)
  error.codi = codi
  return error
}

// Retorna true només si el servei respon 200. Una fallada de xarxa es tracta
// com a "sala no trobada" en aquest servei; si tots dos fallen, ho detecta
// el cridador en no trobar cap 200. No es registra cap resposta: els GET de
// sala no contenen tokens, però tampoc cal exposar-ne el contingut.
const teSala = async (fetchFn, url) => {
  try {
    const resposta = await fetchFn(url)
    return resposta?.status === 200
  } catch {
    return false
  }
}

export async function detectarJoc(codiSala, opcions = {}) {
  const {
    fetchFn = globalThis.fetch,
    apiBase = '/api',
    ideaPartyApiBase = '/idea-party/api'
  } = opcions

  const codi = String(codiSala ?? '').trim().toUpperCase()
  if (!CODI_SALA.test(codi)) {
    throw crearError(
      'El codi de la sala ha de tenir 4 lletres o números.',
      'CODI_INVALID'
    )
  }

  const [classic, ideaParty] = await Promise.all([
    teSala(fetchFn, `${apiBase}/rooms/${codi}`),
    teSala(fetchFn, `${ideaPartyApiBase}/rooms/${codi}`)
  ])

  if (classic && ideaParty) {
    throw crearError(
      'Aquest codi de sala existeix en els dos jocs. Torna a provar amb un codi diferent.',
      'JOC_AMBIGU'
    )
  }

  if (!classic && !ideaParty) {
    throw crearError(
      'No s\'ha trobat cap sala amb aquest codi. Comprova el codi i torna-ho a provar.',
      'SALA_NO_TROBADA'
    )
  }

  return classic ? 'classic' : 'idea-party'
}
