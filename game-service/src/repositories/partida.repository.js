const { consulta } = require('../utils/pool.js');

// GET_LOCK és LONGLONG a MySQL 8 i, amb el pool configurat amb
// bigNumberStrings, arriba com a cadena ('1'); a MariaDB és LONG i arriba com a
// número. Només 1 (en qualsevol d'aquestes formes) vol dir lock obtingut.
function esLockObtingut(valor) {
    return valor === 1 || valor === '1' || valor === true ||
        (typeof valor === 'bigint' && valor === 1n);
}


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

    // Bloqueig advisory compartit amb idea-party-service: el nom del lock
    // inclou la BD (DATABASE()) i el codi, així cap de les dues taules pot
    // triar el mateix codi mentre l'altra el té reservat. S'ha d'executar
    // amb la mateixa connexió de la transacció que després insereix.
    async reservarCodi(codi_partida, conn) {
        const files = await consulta(
            "SELECT GET_LOCK(CONCAT(DATABASE(), ':codi:', ?), 2) AS obtingut",
            [codi_partida],
            conn
        );
        return esLockObtingut(files[0]?.obtingut);
    }

    async alliberarCodi(codi_partida, conn) {
        return consulta(
            "SELECT RELEASE_LOCK(CONCAT(DATABASE(), ':codi:', ?)) AS alliberat",
            [codi_partida],
            conn
        );
    }

    // Lectura a la taula de l'altre servei amb la connexió de la transacció.
    // Un volum antic pot no tenir IDEA_PARTIDA: en aquest cas el codi és lliure.
    async codiEnUsAltreServei(codi_partida, conn) {
        try {
            const files = await consulta(
                "SELECT 1 FROM IDEA_PARTIDA WHERE codi_partida = ? LIMIT 1",
                [codi_partida],
                conn
            );
            return files.length > 0;
        } catch (error) {
            if (error?.code === "ER_NO_SUCH_TABLE") return false;
            throw error;
        }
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

    async update(id_partida, data, conn = null) {
        await consulta(
            `UPDATE PARTIDA
             SET id_categoria = ?, num_rondas = ?, num_participants = ?
             WHERE id_partida = ?`,
            [
                data.id_categoria,
                data.num_rondas,
                data.num_participants,
                id_partida
            ],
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
    // Primer es restringeixen les RONDA a la partida i després s'hi uneixen les
    // RESPUESTA: així SUM només compta respostes d'una ronda d'aquesta partida
    // (una RESPUESTA òrfana o d'una altra partida no pot afegir punts).
    // Es desempata per nom perquè l'ordre sigui determinista.
    async obtenirClassificacioFinal(codi_partida) {
        const sql = `
            SELECT
                p.id_participant,
                p.nom AS participant,
                COALESCE(SUM(re.punts), 0) AS punts_totals
            FROM PARTICIPANTS p
            LEFT JOIN RONDA ro ON ro.codi_partida = p.codi_partida
            LEFT JOIN RESPUESTA re ON re.id_ronda = ro.id_ronda AND re.id_participant = p.id_participant
            WHERE p.codi_partida = ?
            GROUP BY p.id_participant, p.nom
            ORDER BY punts_totals DESC, p.nom ASC
        `;
        return await consulta(sql, [codi_partida]);
    }

    // Una sola lectura consistent amb tot el detall necessari per exportar.
    async obtenirDadesExportacio(codi_partida) {
        const sql = `
            SELECT
                pa.codi_partida,
                pt.nom AS nom_participant,
                ro.nombre_ronda AS ronda,
                pr.enunciat AS pregunta,
                pr.resposta_correcta,
                re.valor_estimat,
                ABS(CAST(re.valor_estimat AS SIGNED) - CAST(pr.resposta_correcta AS SIGNED)) AS distancia,
                re.posicio,
                re.punts,
                SUM(re.punts) OVER (
                    PARTITION BY re.id_participant
                    ORDER BY ro.nombre_ronda
                    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                ) AS total
            FROM PARTIDA pa
            JOIN RONDA ro ON ro.codi_partida = pa.codi_partida
            JOIN PREGUNTA pr ON pr.id_pregunta = ro.id_pregunta
            JOIN RESPUESTA re ON re.id_ronda = ro.id_ronda
            JOIN PARTICIPANTS pt ON pt.id_participant = re.id_participant
                AND pt.codi_partida = pa.codi_partida
            WHERE pa.codi_partida = ?
            ORDER BY ro.nombre_ronda ASC, re.posicio ASC, pt.nom ASC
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
                AND pa.codi_partida = ro.codi_partida
            WHERE ro.codi_partida = ?
            ORDER BY ro.nombre_ronda ASC, re.posicio ASC
        `;
        return await consulta(sql, [codi_partida]);
    }
}

module.exports = PartidaRepository;
