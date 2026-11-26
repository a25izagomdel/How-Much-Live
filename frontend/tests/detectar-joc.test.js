import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import { detectarJoc } from '../src/utils/detectarJoc.js'

const bases = {
  apiBase: '/api',
  ideaPartyApiBase: '/idea-party/api'
}

const resposta = (status) => ({ status, ok: status >= 200 && status < 300 })

// Fetch fals amb dependències injectades: cap servei real, cap token ni log.
const fetchFals = ({ classic = () => resposta(200), ideaParty = () => resposta(404) } = {}) => {
  const urls = []
  const fetchFn = async (url) => {
    urls.push(url)
    if (url.startsWith('/idea-party/api/')) return ideaParty(url)
    return classic(url)
  }
  return { fetchFn, urls }
}

const codiInvalid = async (codi, fetchFn) => {
  await assert.rejects(
    detectarJoc(codi, { ...bases, fetchFn }),
    (error) => {
      assert.equal(error.codi, 'CODI_INVALID')
      assert.match(error.message, /4 lletres o números/)
      return true
    }
  )
}

describe('Detecció automàtica del joc en unir-se', () => {
  it('tria HOW MUCH?! LIVE quan només la REST clàssica respon 200', async () => {
    const { fetchFn, urls } = fetchFals({
      classic: () => resposta(200),
      ideaParty: () => resposta(404)
    })

    // El codi es normalitza (majúscules i sense espais) abans de consultar.
    const joc = await detectarJoc(' a1b2 ', { ...bases, fetchFn })

    assert.equal(joc, 'classic')
    assert.deepEqual(urls, ['/api/rooms/A1B2', '/idea-party/api/rooms/A1B2'])
  })

  it('tria IDEA PARTY quan només la REST pròpia respon 200', async () => {
    const { fetchFn } = fetchFals({
      classic: () => resposta(404),
      ideaParty: () => resposta(200)
    })

    assert.equal(await detectarJoc('IP01', { ...bases, fetchFn }), 'idea-party')
  })

  it('accepta bases absolutes injectades (config.js en producció)', async () => {
    const urls = []
    const fetchFn = async (url) => {
      urls.push(url)
      return resposta(url.includes('idea-party') ? 404 : 200)
    }

    const joc = await detectarJoc('XY89', {
      fetchFn,
      apiBase: 'https://example.test/api',
      ideaPartyApiBase: 'https://example.test/idea-party/api'
    })

    assert.equal(joc, 'classic')
    assert.deepEqual(urls, [
      'https://example.test/api/rooms/XY89',
      'https://example.test/idea-party/api/rooms/XY89'
    ])
  })

  it('falla amb un error clar si el codi existeix en els dos jocs', async () => {
    const { fetchFn } = fetchFals({
      classic: () => resposta(200),
      ideaParty: () => resposta(200)
    })

    await assert.rejects(
      detectarJoc('AB12', { ...bases, fetchFn }),
      (error) => {
        assert.equal(error.codi, 'JOC_AMBIGU')
        assert.match(error.message, /dos jocs/)
        return true
      }
    )
  })

  it('falla amb un error clar si cap dels dos jocs té el codi', async () => {
    const { fetchFn } = fetchFals({
      classic: () => resposta(404),
      ideaParty: () => resposta(404)
    })

    await assert.rejects(
      detectarJoc('ZZZZ', { ...bases, fetchFn }),
      (error) => {
        assert.equal(error.codi, 'SALA_NO_TROBADA')
        assert.match(error.message, /No s'ha trobat cap sala/)
        return true
      }
    )
  })

  it('rebutja codis que no són 4 caràcters [A-Z0-9] sense consultar res', async () => {
    const { fetchFn, urls } = fetchFals()

    for (const codi of ['', 'abc', 'ABCDE', '12-4', 'ñ123']) {
      await codiInvalid(codi, fetchFn)
    }
    assert.deepEqual(urls, [])
  })

  it('tracta una fallada de xarxa d\'un servei com a "sala no trobada"', async () => {
    const { fetchFn: fallaIdea, urls: urlsIdea } = fetchFals({
      classic: () => resposta(200),
      ideaParty: () => { throw new TypeError('Failed to fetch') }
    })
    assert.equal(await detectarJoc('AB12', { ...bases, fetchFn: fallaIdea }), 'classic')
    assert.equal(urlsIdea.length, 2)

    const { fetchFn: fallaClassic } = fetchFals({
      classic: () => { throw new TypeError('Failed to fetch') },
      ideaParty: () => resposta(200)
    })
    assert.equal(await detectarJoc('AB12', { ...bases, fetchFn: fallaClassic }), 'idea-party')
  })

  it('dona l\'error de "sala no trobada" si la xarxa falla als dos serveis', async () => {
    const { fetchFn } = fetchFals({
      classic: () => { throw new TypeError('Failed to fetch') },
      ideaParty: () => { throw new TypeError('Failed to fetch') }
    })

    await assert.rejects(
      detectarJoc('AB12', { ...bases, fetchFn }),
      (error) => {
        assert.equal(error.codi, 'SALA_NO_TROBADA')
        return true
      }
    )
  })
})
