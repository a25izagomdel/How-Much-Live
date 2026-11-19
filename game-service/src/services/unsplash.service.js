// Servei per obtenir imatges relacionades mitjançant l'API oficial d'Unsplash.
// Utilitza el `fetch` natiu de Node.js (sense dependències externes) i una memòria
// cau senzilla per reduir peticions repetides.

const UNSPLASH_API_URL = "https://api.unsplash.com/search/photos";
const REQUEST_TIMEOUT_MS = 4000;
const MAX_CACHE_ENTRIES = 200;

// Diccionari senzill de termes habituals (català/castellà → anglès) perquè
// Unsplash retorni resultats més precisos.
const DICCIONARI_TEMES = [
  ["harry potter", "magic books library"],
  ["mur de berlin", "berlin wall germany"],
  ["muro de berlin", "berlin wall germany"],
  ["unio europea", "european union flag"],
  ["union europea", "european union flag"],
  ["guerra mundial", "vintage history museum"],
  ["equador", "earth space equator"],
  ["ecuador", "earth space equator"],
  ["everest", "mount everest himalaya"],
  ["picasso", "painting art museum"],
  ["guernica", "painting art museum"],
  ["australia", "australia landscape"],
  ["tauro", "shark ocean"],
  ["tiburon", "shark ocean"],
  ["aranya", "spider nature macro"],
  ["arana", "spider nature macro"],
  ["balena", "whale ocean"],
  ["ballena", "whale ocean"],
  ["elefant", "elephant wildlife"],
  ["elefante", "elephant wildlife"],
  ["lleo", "lion wildlife"],
  ["leon", "lion wildlife"],
  ["dofi", "dolphin ocean"],
  ["delfin", "dolphin ocean"],
  ["futbol", "football soccer stadium"],
  ["basquet", "basketball court"],
  ["baloncesto", "basketball court"],
  ["tenis", "tennis court"],
  ["lluna", "moon space"],
  ["luna", "moon space"],
  ["sol", "sun solar system"],
  ["terra", "planet earth space"],
  ["tierra", "planet earth space"],
  ["planeta", "planet outer space"],
  ["espai", "outer space cosmos"],
  ["espacio", "outer space cosmos"],
  ["llum", "speed of light laser"],
  ["luz", "speed of light laser"],
  ["ossos", "human skeleton anatomy"],
  ["huesos", "human skeleton anatomy"],
  ["sang", "blood cells science"],
  ["sangre", "blood cells science"],
  ["llibres", "books library"],
  ["libros", "books library"],
  ["muntanya", "mountain landscape"],
  ["montana", "mountain landscape"],
  ["ocea", "deep ocean sea"],
  ["oceano", "deep ocean sea"],
  ["volca", "volcano eruption"],
  ["volcan", "volcano eruption"],
  ["cinema", "cinema movie theater"],
  ["pelicula", "cinema movie theater"],
  ["musica", "music concert"],
  ["tecnologia", "modern technology computer"],
  ["ordinador", "computer technology"],
  ["ordenador", "computer technology"],
];

const MAPA_CATEGORIES = {
  geografia: "world landscape map",
  historia: "historical monument architecture",
  ciencia: "science cosmos laboratory",
  naturalesa: "nature wildlife forest",
  entreteniment: "cinema entertainment theater",
  esports: "sports stadium competition",
  art: "art museum painting",
  general: "planet earth cosmos",
};

const STOPWORDS = new Set([
  "a", "al", "als", "amb", "any", "aproximada", "aproximadament", "aproximadamente",
  "aproximado", "com", "como", "con", "cuanta", "cuantas", "cuanto", "cuantos",
  "de", "del", "dels", "dies", "dias", "el", "els", "en", "es", "esta", "estan",
  "fer", "formen", "forma", "fue", "ha", "han", "hi", "i", "la", "las", "les",
  "lo", "los", "mes", "mas", "mesura", "mide", "molt", "o", "para", "part", "parte",
  "per", "pesa", "por", "qual", "quals", "quan", "quant", "quanta", "quantes",
  "quants", "que", "qui", "quin", "quina", "quins", "se", "ser", "son", "su",
  "tarda", "te", "tenen", "tiene", "tienen", "un", "una", "unes", "uns", "va",
  "van", "viatja", "y"
]);

// Memòria cau compartida: terme normalitzat → resultat d'Unsplash (o null)
const cacheImatges = new Map();
let avisSenseClauMostrat = false;

function normalitzarText(text = "") {
  return String(text)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function obtenirParaulaClau(pregunta = {}) {
  if (pregunta.imagen_keyword && String(pregunta.imagen_keyword).trim()) {
    return String(pregunta.imagen_keyword).trim();
  }

  const enunciatNorm = normalitzarText(pregunta.enunciat);

  // 1. Cerca coincidència directa al diccionari de temes
  for (const [clau, traduccio] of DICCIONARI_TEMES) {
    const regex = new RegExp(`\\b${clau}\\b`);
    if (regex.test(enunciatNorm)) {
      return traduccio;
    }
  }

  // 2. Extreu fins a 3 paraules significatives de l'enunciat
  const paraules = enunciatNorm
    .split(" ")
    .filter((p) => p.length > 2 && !STOPWORDS.has(p) && !/^\d+$/.test(p));

  const categoriaNorm = normalitzarText(pregunta.nom_categoria);
  const categoriaEn = MAPA_CATEGORIES[categoriaNorm] || "";

  if (paraules.length > 0) {
    return paraules.slice(0, 3).join(" ");
  }

  return categoriaEn || "cosmos space";
}

function guardarEnCache(clau, valor) {
  if (cacheImatges.size >= MAX_CACHE_ENTRIES) {
    const primeraClau = cacheImatges.keys().next().value;
    cacheImatges.delete(primeraClau);
  }
  cacheImatges.set(clau, valor);
}

class UnsplashService {
  /**
   * Cerca una imatge horitzontal a Unsplash per al terme indicat.
   * Retorna null si no hi ha API key, no hi ha resultats o falla la petició.
   */
  async buscarImatge(terme) {
    const query = String(terme || "").trim();
    if (!query) return null;

    const clauCache = normalitzarText(query) || query.toLowerCase();
    if (cacheImatges.has(clauCache)) {
      return cacheImatges.get(clauCache);
    }

    const accessKey = process.env.UNSPLASH_ACCESS_KEY?.trim();
    if (!accessKey) {
      if (!avisSenseClauMostrat) {
        console.warn(
          "[Unsplash] UNSPLASH_ACCESS_KEY no configurada; les preguntes es mostraran sense fotografia."
        );
        avisSenseClauMostrat = true;
      }
      return null;
    }

    try {
      const url = new URL(UNSPLASH_API_URL);
      url.searchParams.set("query", query);
      url.searchParams.set("per_page", "1");
      url.searchParams.set("orientation", "landscape");
      url.searchParams.set("content_filter", "high");

      const response = await fetch(url.toString(), {
        headers: {
          Authorization: `Client-ID ${accessKey}`,
          "Accept-Version": "v1",
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        console.warn(
          `[Unsplash] Resposta HTTP ${response.status} per a "${query}"`
        );
        return null;
      }

      const data = await response.json();
      const foto = data?.results?.[0];

      if (!foto?.urls) {
        guardarEnCache(clauCache, null);
        return null;
      }

      const resultat = {
        url: foto.urls.regular || foto.urls.small || null,
        alt: foto.alt_description || foto.description || query,
        keyword: query,
        author: foto.user?.name || null,
      };

      guardarEnCache(clauCache, resultat);
      return resultat;
    } catch (error) {
      console.warn(
        `[Unsplash] No s'ha pogut obtenir imatge per a "${query}": ${error.message}`
      );
      return null;
    }
  }

  /**
   * Resol la imatge d'una pregunta: reutilitza `imagen_url` si ja existeix a BD;
   * si no, consulta Unsplash i guarda la URL a BD per evitar peticions futures.
   */
  async resoldreImatgePregunta(pregunta, rondaRepository = null) {
    if (!pregunta) {
      return { imagen_url: null, imagen_alt: null };
    }

    if (pregunta.imagen_url) {
      return {
        imagen_url: pregunta.imagen_url,
        imagen_alt: pregunta.imagen_alt || pregunta.enunciat || "Imatge de la pregunta",
      };
    }

    const keyword = obtenirParaulaClau(pregunta);
    const trobada = await this.buscarImatge(keyword);

    if (!trobada?.url) {
      return { imagen_url: null, imagen_alt: null };
    }

    const imagen_url = trobada.url;
    const imagen_alt = pregunta.imagen_alt || trobada.alt || pregunta.enunciat;

    if (rondaRepository && pregunta.id_pregunta) {
      try {
        await rondaRepository.actualitzarImatgePregunta(pregunta.id_pregunta, {
          imagen_url,
          imagen_keyword: pregunta.imagen_keyword || keyword,
          imagen_alt,
        });
      } catch (error) {
        console.warn(
          `[Unsplash] No s'ha pogut guardar la imatge a BD (pregunta ${pregunta.id_pregunta}): ${error.message}`
        );
      }
    }

    return { imagen_url, imagen_alt };
  }
}

module.exports = {
  UnsplashService,
  obtenirParaulaClau,
};
