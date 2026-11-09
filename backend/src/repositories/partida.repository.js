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

    async findByCodigo(codigo, conn = null) {
        const rows = await consulta(
            "SELECT * FROM PARTIDA WHERE codi_partida = ?",
            [codigo],
            conn
        );
        return rows[0] || null;
    }

    // Bloqueja la fila de la partida dins d'una transacció.
    // Serveix perquè la comprovació del límit de participants sigui atòmica.
    async findByCodigoAmbBloqueig(codigo, conn) {
        const rows = await consulta(
            "SELECT * FROM PARTIDA WHERE codi_partida = ? FOR UPDATE",
            [codigo],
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

    async updateStatus(id, estat, conn = null) {
        await consulta(
            "UPDATE PARTIDA SET estat = ? WHERE id_partida = ?",
            [estat, id],
            conn
        );

        return this.findById(id, conn);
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
