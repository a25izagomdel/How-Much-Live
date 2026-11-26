// Adaptador de catàleg de Fase 3: selecció de preguntes comunes, sense
// repetició, i projeccions públiques que no contenen resposta_correcta.
const { ErrorDomini } = require("../utils/app-error.js");
const { aDecimal } = require("../utils/bigint.js");
const { CatalogRepository } = require("./catalog.repository.js");

function esComodi(idCategoria) {
    return idCategoria === null || idCategoria === undefined || Number(idCategoria) === 8;
}

class CatalogService {
    constructor({ repositori, randomInt } = {}) {
        this.repositori = repositori || new CatalogRepository();
        this.randomInt = randomInt || ((max) => require("node:crypto").randomInt(max));
    }

    preguntaPublica(pregunta) {
        return {
            id_pregunta: Number(pregunta.id_pregunta),
            enunciat: pregunta.enunciat,
            unitat: pregunta.unitat ?? null,
            minimo: aDecimal(pregunta.minimo),
            maximo: aDecimal(pregunta.maximo),
            id_categoria: pregunta.id_categoria === null || pregunta.id_categoria === undefined
                ? null
                : Number(pregunta.id_categoria),
            nom_categoria: pregunta.nom_categoria ?? null
        };
    }

    async categories() {
        const files = await this.repositori.categories();
        return files.map((fila) => ({
            id_categoria: Number(fila.id_categoria),
            nom_categoria: fila.nom_categoria
        }));
    }

    async llistar({ id_categoria = null, limit = 20, offset = 0 } = {}) {
        const resultat = await this.repositori.llistarPubliques({
            id_categoria,
            limit,
            offset
        });
        return {
            preguntes: resultat.preguntes.map((pregunta) => this.preguntaPublica(pregunta)),
            total: resultat.total,
            limit,
            offset
        };
    }

    // Retorna preguntes "internes": inclouen resposta_correcta com a cadena
    // decimal perquè el servei de torns pugui calcular la distància. Aquest
    // resultat mai s'ha de difondre directament.
    async seleccionarPreguntes({ id_categoria = null, quantitat = 1, usades = new Set() } = {}) {
        if (!Number.isInteger(quantitat) || quantitat < 1) {
            throw new ErrorDomini("NO_QUESTIONS", 400, "Nombre de preguntes no vàlid");
        }
        if (!esComodi(id_categoria) && !Number.isInteger(Number(id_categoria))) {
            throw new ErrorDomini("NO_QUESTIONS", 400, "Categoria no vàlida");
        }

        const files = await this.repositori.idsPreguntes({ id_categoria });
        const disponibles = files
            .map((fila) => Number(fila.id_pregunta))
            .filter((id) => Number.isInteger(id) && !usades.has(id));

        if (disponibles.length < quantitat) {
            throw new ErrorDomini(
                "NO_QUESTIONS",
                503,
                "No hi ha prou preguntes no repetides per a la partida"
            );
        }

        for (let i = disponibles.length - 1; i > 0; i--) {
            const j = this.randomInt(i + 1);
            [disponibles[i], disponibles[j]] = [disponibles[j], disponibles[i]];
        }

        const seleccionades = [];
        for (const id of disponibles.slice(0, quantitat)) {
            const pregunta = await this.repositori.obtenirPerJoc(id);
            if (!pregunta) {
                throw new ErrorDomini("QUESTION_NOT_FOUND", 503, "Pregunta no trobada");
            }
            seleccionades.push(pregunta);
        }
        return seleccionades;
    }
}

module.exports = { CatalogService, esComodi };
