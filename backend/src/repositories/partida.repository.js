const { consulta, obtenirConnexio, tancarPool } = require('../utils/pool.js');


 class PartidaRepository {

    async findAll() {
        const rows = await consulta(
            "SELECT * FROM PARTIDA"
        );
        return rows;
    }

    async findById(id) {
        const rows = await consulta(
            "SELECT * FROM PARTIDA WHERE id_partida = ?",
            [id]
        );
        return rows[0] || null;
    }

    async findByCodigo(codigo) {
        const rows = await consulta(
            "SELECT * FROM PARTIDA WHERE codi_partida = ?",
            [codigo]
        );
        return rows[0] || null;
    }

    async create(data) {
       const result = await consulta(
            `INSERT INTO PARTIDA
            (estat, codi_partida, data_inici, id_categoria, num_rondas)
            VALUES (?, ?, ?, ?, ?)`,
            [
                data.estat,
                data.codi_partida,
                data.data_inici ?? null,
                data.id_categoria,
                data.num_rondas
            ]
        );
        
        return this.findById(result.insertId);
    }

    async updateStatus(id, estat) {
        await consulta(
            "UPDATE PARTIDA SET estat = ? WHERE id_partida = ?",
            [estat, id]
        );

        return this.findById(id);
    }

    async delete(id) {
        const result = await consulta(
            "DELETE FROM PARTIDA WHERE id_partida = ?",
            [id]
        );

        return result.affectedRows > 0;
    }
}

module.exports = PartidaRepository;