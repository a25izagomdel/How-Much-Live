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

    // Obté la classificació final de la partida, amb els participants i els seus punts totals.
    async obtenirClassificacioFinal(codi_partida) {
    const sql = `
        SELECT 
            p.nom AS participant,
            COALESCE(SUM(r.punts), 0) AS punts_totals
        FROM PARTICIPANTS p
        LEFT JOIN RESPUESTA r ON p.id_participant = r.id_participant
        WHERE p.codi_partida = ?
        GROUP BY p.id_participant, p.nom
        ORDER BY punts_totals DESC
    `;
    return await consulta(sql, [codi_partida]);
    }

    // Obté el detall de les respostes de cada participant per ronda, amb la pregunta, la resposta correcta i la resposta donada.
    async obtenirDetallRespostes(codi_partida) {
        const sql = `
            SELECT 
                ro.nombre_ronda AS ronda,
                pr.enunciat AS pregunta,
                pr.resposta_correcta,
                pa.nom AS participant,
                re.valor_estimat AS resposta_donada,
                re.posicio,
                re.punts AS punts_ronda
            FROM RONDA ro
            JOIN PREGUNTA pr ON ro.id_pregunta = pr.id_pregunta
            JOIN RESPUESTA re ON ro.id_ronda = re.id_ronda
            JOIN PARTICIPANTS pa ON re.id_participant = pa.id_participant
            WHERE ro.codi_partida = ?
            ORDER BY ro.nombre_ronda ASC, re.posicio ASC
        `;
        return await consulta(sql, [codi_partida]);
    }
}

module.exports = PartidaRepository;
