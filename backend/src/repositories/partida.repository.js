const { consulta, obtenirConnexio, tancarPool } = require('../utils/pool.js');


export class PartidaRepository {

    async findAll() {
        const [rows] = await consulta(
            "SELECT * FROM partida"
        );
        return rows;
    }

    async findById(id) {
        const [rows] = await consulta(
            "SELECT * FROM partida WHERE id_partida = ?",
            [id]
        );
        return rows[0] || null;
    }

    async findByCodigo(codigo) {
        const [rows] = await consulta(
            "SELECT * FROM partida WHERE codigo_part" 
        )
    }



}