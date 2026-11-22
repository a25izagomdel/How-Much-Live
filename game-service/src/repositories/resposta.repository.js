const { consulta } = require('../utils/pool.js');


class RespostaRepository {

    async findAll() {
        return consulta("SELECT * FROM RESPUESTA");
    }

    async findById(id, conn = null) {
        const rows = await consulta(
            "SELECT * FROM RESPUESTA WHERE id_resposta = ?",
            [id],
            conn
        );
        return rows[0] || null;
    }

    async findByRonda(id_ronda, conn = null) {
        return consulta(
            "SELECT * FROM RESPUESTA WHERE id_ronda = ?",
            [id_ronda],
            conn
        );
    }

    async findByParticipant(id_participant, conn = null) {
        return consulta(
            "SELECT * FROM RESPUESTA WHERE id_participant = ?",
            [id_participant],
            conn
        );
    }

    async findByParticipantIRonda(id_participant, id_ronda, conn = null) {
        const rows = await consulta(
            `SELECT * FROM RESPUESTA
             WHERE id_participant = ? AND id_ronda = ?`,
            [id_participant, id_ronda],
            conn
        );
        return rows[0] || null;
    }

    // Punts ja consolidats d'un participant. Si es reconecta a mitja ronda,
    // se n'exclou la ronda oberta perquè encara es tornarà a sumar.
    async sumPuntsByParticipant(id_participant, rondaExclosa = null, conn = null) {
        const rows = await consulta(
            `SELECT COALESCE(SUM(punts), 0) AS total
             FROM RESPUESTA
             WHERE id_participant = ?
               AND (? IS NULL OR id_ronda <> ?)`,
            [id_participant, rondaExclosa, rondaExclosa],
            conn
        );

        return Number(rows[0]?.total ?? 0);
    }

    async create(data, conn = null) {
        const result = await consulta(
            `INSERT INTO RESPUESTA
             (id_participant, id_ronda, valor_estimat, posicio, punts)
             VALUES (?, ?, ?, ?, ?)`,
            [
                data.id_participant,
                data.id_ronda,
                data.valor_estimat,
                data.posicio,
                data.punts
            ],
            conn
        );

        return this.findById(result.insertId, conn);
    }

    async actualitzarValorEstimat(id_resposta, valor_estimat, conn = null) {
        await consulta(
            "UPDATE RESPUESTA SET valor_estimat = ? WHERE id_resposta = ?",
            [valor_estimat, id_resposta],
            conn
        );

        return this.findById(id_resposta, conn);
    }

    async updatePosicioPunts(id, posicio, punts, conn = null) {
        await consulta(
            "UPDATE RESPUESTA SET posicio = ?, punts = ? WHERE id_resposta = ?",
            [posicio, punts, id],
            conn
        );
    }

    async delete(id, conn = null) {
        const result = await consulta(
            "DELETE FROM RESPUESTA WHERE id_resposta = ?",
            [id],
            conn
        );

        return result.affectedRows > 0;
    }
}

module.exports = RespostaRepository;
