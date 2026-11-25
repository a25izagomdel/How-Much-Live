const { consulta } = require('../utils/pool.js');

// Categoria comodí creada a database/init.sql: qualsevol pregunta és vàlida.
const CATEGORIA_GENERAL = 8;

class RondaRepository {

    async findAll() {
        return consulta("SELECT * FROM RONDA");
    }

    async findById(id, conn = null) {
        const rows = await consulta(
            "SELECT * FROM RONDA WHERE id_ronda = ?",
            [id],
            conn
        );
        return rows[0] || null;
    }

    // Bloqueja la fila de la ronda dins d'una transacció. És el primer
    // bloqueig de la seqüència RONDA → PARTIDA → RESPUESTA.
    async findByIdAmbBloqueig(id, conn = null) {
        const rows = await consulta(
            "SELECT * FROM RONDA WHERE id_ronda = ? FOR UPDATE",
            [id],
            conn
        );
        return rows[0] || null;
    }

    async findByPartida(codi_partida, conn = null) {
        return consulta(
            "SELECT * FROM RONDA WHERE codi_partida = ? ORDER BY nombre_ronda",
            [codi_partida],
            conn
        );
    }

    // Retorna la ronda juntament amb la resposta correcta de la seva pregunta.
    async findAmbPregunta(id, conn = null) {
        const rows = await consulta(
            `SELECT r.*, p.resposta_correcta
             FROM RONDA r
             JOIN PREGUNTA p ON p.id_pregunta = r.id_pregunta
             WHERE r.id_ronda = ?`,
            [id],
            conn
        );
        return rows[0] || null;
    }

    // Retorna tots els ids de pregunta candidats per a una categoria.
    // La categoria 8 ("General") és un comodí: qualsevol pregunta val.
    // El sorteig sense repetició es fa al servei ().
    async findPreguntaIds(id_categoria = null, conn = null) {
        const general =
            id_categoria === null || Number(id_categoria) === CATEGORIA_GENERAL;

        const rows = general
            ? await consulta("SELECT id_pregunta FROM PREGUNTA", [], conn)
            : await consulta(
                "SELECT id_pregunta FROM PREGUNTA WHERE id_categoria = ?",
                [id_categoria],
                conn
            );

        return rows.map((row) => row.id_pregunta);
    }

    // Retorna les rondes de la partida juntament amb la seva pregunta i camps d'imatge.
    // Si la BD encara no ha aplicat la migració 2026-11-19_pregunta_imagen.sql,
    // fa fallback automàtic per no trencar la partida.
    async findPreguntesByPartida(codi_partida, conn = null) {
        try {
            return await consulta(
                `SELECT r.id_ronda, r.nombre_ronda, r.estat, p.id_pregunta,
                        p.enunciat, p.unitat, p.minimo, p.maximo, p.resposta_correcta,
                        c.nom_categoria, p.imagen_url, p.imagen_keyword, p.imagen_alt
                 FROM RONDA r
                 JOIN PREGUNTA p ON p.id_pregunta = r.id_pregunta
                 LEFT JOIN CATEGORIA c ON c.id_categoria = p.id_categoria
                 WHERE r.codi_partida = ?
                 ORDER BY r.nombre_ronda`,
                [codi_partida],
                conn
            );
        } catch (error) {
            if (error.code !== 'ER_BAD_FIELD_ERROR') throw error;

            console.warn(
                "[DB] Falten les columnes imagen_url/imagen_keyword/imagen_alt a PREGUNTA. Aplica database/migrations/2026-11-19_pregunta_imagen.sql"
            );

            return consulta(
                `SELECT r.id_ronda, r.nombre_ronda, r.estat, p.id_pregunta,
                        p.enunciat, p.unitat, p.minimo, p.maximo, p.resposta_correcta,
                        c.nom_categoria
                 FROM RONDA r
                 JOIN PREGUNTA p ON p.id_pregunta = r.id_pregunta
                 LEFT JOIN CATEGORIA c ON c.id_categoria = p.id_categoria
                 WHERE r.codi_partida = ?
                 ORDER BY r.nombre_ronda`,
                [codi_partida],
                conn
            );
        }
    }

    // Guarda la URL, la paraula clau i l'alt obtinguts d'Unsplash per reutilitzar-los.
    async actualitzarImatgePregunta(id_pregunta, { imagen_url, imagen_keyword = null, imagen_alt = null }, conn = null) {
        try {
            await consulta(
                `UPDATE PREGUNTA
                 SET imagen_url = COALESCE(imagen_url, ?),
                     imagen_keyword = COALESCE(imagen_keyword, ?),
                     imagen_alt = COALESCE(imagen_alt, ?)
                 WHERE id_pregunta = ?`,
                [imagen_url, imagen_keyword, imagen_alt, id_pregunta],
                conn
            );
        } catch (error) {
            if (error.code === 'ER_BAD_FIELD_ERROR') {
                return;
            }
            throw error;
        }
    }

    async create(data, conn = null) {
        const result = await consulta(
            `INSERT INTO RONDA
            (nombre_ronda, estat, codi_partida, id_pregunta)
            VALUES (?, ?, ?, ?)`,
            [
                data.nombre_ronda,
                data.estat,
                data.codi_partida,
                data.id_pregunta
            ],
            conn
        );

        return this.findById(result.insertId, conn);
    }

    async actualitzarEstat(id_ronda, estat, conn = null) {
        await consulta(
            "UPDATE RONDA SET estat = ? WHERE id_ronda = ?",
            [estat, id_ronda],
            conn
        );

        return this.findById(id_ronda, conn);
    }

    async delete(id, conn = null) {
        const result = await consulta(
            "DELETE FROM RONDA WHERE id_ronda = ?",
            [id],
            conn
        );

        return result.affectedRows > 0;
    }

    async deleteByPartida(codi_partida, conn = null) {
        const result = await consulta(
            "DELETE FROM RONDA WHERE codi_partida = ?",
            [codi_partida],
            conn
        );

        return result.affectedRows;
    }
}

module.exports = RondaRepository;
