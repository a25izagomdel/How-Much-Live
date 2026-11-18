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

    // Retorna les rondes de la partida juntament amb la seva pregunta.
    async findPreguntesByPartida(codi_partida, conn = null) {
        return consulta(
            `SELECT r.id_ronda, r.nombre_ronda, r.estat, p.id_pregunta,
                    p.enunciat, p.unitat, p.minimo, p.maximo, p.resposta_correcta
             FROM RONDA r
             JOIN PREGUNTA p ON p.id_pregunta = r.id_pregunta
             WHERE r.codi_partida = ?
             ORDER BY r.nombre_ronda`,
            [codi_partida],
            conn
        );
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
}

module.exports = RondaRepository;
