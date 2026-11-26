// Repositori readonly del catàleg. SQL parametritzat i columnes explícites:
// mai SELECT *. La solució només surt del mètode intern obtenirPerJoc().
const { consultaCatalog } = require("./pool.js");

const COLUMNES_PUBLIQUES =
    "p.id_pregunta, p.enunciat, p.unitat, p.minimo, p.maximo, p.id_categoria, c.nom_categoria";

function filtreCategoria(idCategoria) {
    // null i 8 (General) són comodí: qualsevol pregunta és vàlida.
    if (idCategoria === null || idCategoria === undefined || Number(idCategoria) === 8) {
        return { sql: "", params: [] };
    }
    return { sql: "WHERE p.id_categoria = ?", params: [Number(idCategoria)] };
}

class CatalogRepository {
    constructor({ consulta = consultaCatalog } = {}) {
        this.consulta = consulta;
    }

    categories() {
        return this.consulta(
            "SELECT id_categoria, nom_categoria FROM CATEGORIA ORDER BY id_categoria"
        );
    }

    idsPreguntes({ id_categoria = null } = {}) {
        const filtre = filtreCategoria(id_categoria);
        const sql = `SELECT p.id_pregunta FROM PREGUNTA p ${filtre.sql} ORDER BY p.id_pregunta`;
        return this.consulta(sql, filtre.params);
    }

    obtenirPublica(id_pregunta) {
        return this.consulta(
            `SELECT ${COLUMNES_PUBLIQUES}
             FROM PREGUNTA p LEFT JOIN CATEGORIA c ON c.id_categoria = p.id_categoria
             WHERE p.id_pregunta = ?`,
            [id_pregunta]
        ).then((files) => files[0] || null);
    }

    // Únic mètode que llegeix la solució. El seu resultat no s'ha de serialitzar
    // mai en un DTO públic ni en un esdeveniment anterior al tancament.
    obtenirPerJoc(id_pregunta) {
        return this.consulta(
            `SELECT ${COLUMNES_PUBLIQUES}, p.resposta_correcta
             FROM PREGUNTA p LEFT JOIN CATEGORIA c ON c.id_categoria = p.id_categoria
             WHERE p.id_pregunta = ?`,
            [id_pregunta]
        ).then((files) => files[0] || null);
    }

    async llistarPubliques({ id_categoria = null, limit = 20, offset = 0 } = {}) {
        const filtre = filtreCategoria(id_categoria);
        const [preguntes, recompte] = await Promise.all([
            this.consulta(
                `SELECT ${COLUMNES_PUBLIQUES}
                 FROM PREGUNTA p LEFT JOIN CATEGORIA c ON c.id_categoria = p.id_categoria
                 ${filtre.sql}
                 ORDER BY p.id_pregunta LIMIT ? OFFSET ?`,
                [...filtre.params, limit, offset]
            ),
            this.consulta(
                `SELECT COUNT(*) AS total FROM PREGUNTA p ${filtre.sql}`,
                filtre.params
            )
        ]);
        return {
            preguntes,
            total: Number(recompte[0]?.total ?? 0)
        };
    }
}

module.exports = { CatalogRepository, COLUMNES_PUBLIQUES, filtreCategoria };
