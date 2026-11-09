const { consulta } = require('../utils/pool.js');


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

    // Agafa una pregunta aleatòria que existeixi realment a la BD.
    // Properament es canviarà per llegir de data/questions.json.
    async findRandomPreguntaId(conn = null) {
        const rows = await consulta(
            "SELECT id_pregunta FROM PREGUNTA ORDER BY RAND() LIMIT 1",
            [],
            conn
        );
        return rows[0]?.id_pregunta ?? null;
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

    async updateStatus(id, estat, conn = null) {
        await consulta(
            "UPDATE RONDA SET estat = ? WHERE id_ronda = ?",
            [estat, id],
            conn
        );

        return this.findById(id, conn);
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
