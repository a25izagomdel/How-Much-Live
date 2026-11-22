const { randomUUID } = require('node:crypto');
const { consulta } = require('../utils/pool.js');


class ParticipantRepository {

    async findAll() {
        return consulta("SELECT * FROM PARTICIPANTS");
    }

    async findById(id, conn = null) {
        const rows = await consulta(
            "SELECT * FROM PARTICIPANTS WHERE id_participant = ?",
            [id],
            conn
        );
        return rows[0] || null;
    }

    async findByPartida(codi_partida, conn = null) {
        return consulta(
            "SELECT * FROM PARTICIPANTS WHERE codi_partida = ?",
            [codi_partida],
            conn
        );
    }

    async findByPartidaINom(codi_partida, nom, conn = null) {
        const rows = await consulta(
            "SELECT * FROM PARTICIPANTS WHERE codi_partida = ? AND nom = ?",
            [codi_partida, nom],
            conn
        );
        return rows[0] || null;
    }

    async countByPartida(codi_partida, conn = null) {
        const rows = await consulta(
            "SELECT COUNT(*) AS total FROM PARTICIPANTS WHERE codi_partida = ?",
            [codi_partida],
            conn
        );
        return Number(rows[0].total);
    }

    async create(data, conn = null) {
        // El token es genera sempre al servidor: qualsevol rejoin_token que
        // arribi a `data` s'ignora, encara que cap ruta el faci servir avui.
        const rejoin_token = randomUUID();

        const result = await consulta(
            `INSERT INTO PARTICIPANTS (nom, codi_partida, rejoin_token)
             VALUES (?, ?, ?)`,
            [data.nom, data.codi_partida, rejoin_token],
            conn
        );

        return this.findById(result.insertId, conn);
    }

    async update(id, nom, conn = null) {
        await consulta(
            "UPDATE PARTICIPANTS SET nom = ? WHERE id_participant = ?",
            [nom, id],
            conn
        );

        return this.findById(id, conn);
    }

    async delete(id, conn = null) {
        const result = await consulta(
            "DELETE FROM PARTICIPANTS WHERE id_participant = ?",
            [id],
            conn
        );

        return result.affectedRows > 0;
    }
}

module.exports = ParticipantRepository;
