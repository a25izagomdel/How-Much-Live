const { consulta } = require('../utils/pool.js');


class PartidaRepository {

    async findAll() {
        const rows = await consulta(
            "SELECT * FROM PARTIDA"
        );
        return rows;
    }

    async findById(id, conn = null) {
        const rows = await consulta(
            "SELECT * FROM PARTIDA WHERE id_partida = ?",
            [id],
            conn
        );
        return rows[0] || null;
    }

    async findByCodiPartida(codi_partida, conn = null) {
        const rows = await consulta(
            "SELECT * FROM PARTIDA WHERE codi_partida = ?",
            [codi_partida],
            conn
        );
        return rows[0] || null;
    }

    // Bloqueja la fila de la partida dins d'una transacció.
    // Serveix perquè la comprovació del límit de participants sigui atòmica.
    async findByCodiPartidaAmbBloqueig(codi_partida, conn) {
        const rows = await consulta(
            "SELECT * FROM PARTIDA WHERE codi_partida = ? FOR UPDATE",
            [codi_partida],
            conn
        );
        return rows[0] || null;
    }

    async create(data, conn = null) {
        const result = await consulta(
            `INSERT INTO PARTIDA
            (estat, codi_partida, data_inici, id_categoria, num_rondas, num_participants)
            VALUES (?, ?, ?, ?, ?, ?)`,
            [
                data.estat,
                data.codi_partida,
                data.data_inici ?? null,
                data.id_categoria,
                data.num_rondas,
                data.num_participants
            ],
            conn
        );

        return this.findById(result.insertId, conn);
    }

    async actualitzarEstat(id_partida, estat, conn = null) {
        await consulta(
            "UPDATE PARTIDA SET estat = ? WHERE id_partida = ?",
            [estat, id_partida],
            conn
        );

        return this.findById(id_partida, conn);
    }

    async delete(id, conn = null) {
        const result = await consulta(
            "DELETE FROM PARTIDA WHERE id_partida = ?",
            [id],
            conn
        );

        return result.affectedRows > 0;
    }
}

module.exports = PartidaRepository;
