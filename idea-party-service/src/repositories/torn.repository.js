// Repositori de torns de Fase 3. Estén SalaRepository per compartir el mateix
// pool i, sobretot, l'ordre de bloqueig:
// IDEA_PARTIDA → IDEA_TABLERO → IDEA_CASILLA → IDEA_JUGADOR → IDEA_TURNO → IDEA_RESPUESTA.
const SalaRepository = require("./sala.repository.js");

const COLUMNES_TORN =
    "id_turno, id_partida, numero, estat, id_pregunta, modalitat, deadline_vot";
const COLUMNES_RESPOSTA =
    "id_respuesta, id_turno, id_jugador, valor_estimat, distancia";

class TornRepository extends SalaRepository {
    // ---- IDEA_TURNO -------------------------------------------------------

    bloquejarTornsPartida(id_partida, conn) {
        return this.consulta(
            `SELECT ${COLUMNES_TORN} FROM IDEA_TURNO
             WHERE id_partida = ? AND estat = 'obert' FOR UPDATE`,
            [id_partida],
            conn
        );
    }

    bloquejarTornObert(codi_partida, conn) {
        return this.consulta(
            `SELECT t.id_turno, t.id_partida, t.numero, t.estat, t.id_pregunta,
                    t.modalitat, t.deadline_vot
             FROM IDEA_TURNO t
             JOIN IDEA_PARTIDA p ON p.id_partida = t.id_partida
             WHERE p.codi_partida = ? AND t.estat = 'obert' FOR UPDATE`,
            [codi_partida],
            conn
        ).then((files) => files[0] || null);
    }

    maxNumeroTorn(id_partida, conn = null) {
        return this.consulta(
            "SELECT MAX(numero) AS maxim FROM IDEA_TURNO WHERE id_partida = ?",
            [id_partida],
            conn
        ).then((files) => Number(files[0]?.maxim ?? 0));
    }

    insertTorn(dades, conn) {
        return this.consulta(
            `INSERT INTO IDEA_TURNO
             (id_partida, numero, estat, id_pregunta, modalitat, deadline_vot)
             VALUES (?, ?, 'obert', ?, ?, ?)`,
            [
                dades.id_partida,
                dades.numero,
                dades.id_pregunta ?? null,
                dades.modalitat ?? null,
                dades.deadline_vot ?? null
            ],
            conn
        ).then((resultat) => resultat.insertId);
    }

    tancarTorn(id_turno, conn) {
        return this.consulta(
            "UPDATE IDEA_TURNO SET estat = 'tancat' WHERE id_turno = ? AND estat = 'obert'",
            [id_turno],
            conn
        ).then((resultat) => Number(resultat.affectedRows ?? 0));
    }

    // ---- IDEA_PREGUNTA ----------------------------------------------------

    insertPregunta(id_turno, pregunta, conn) {
        return this.consulta(
            `INSERT INTO IDEA_PREGUNTA
             (id_turno, id_pregunta, enunciat, resposta_correcta, unitat, minimo, maximo)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                id_turno,
                pregunta.id_pregunta,
                pregunta.enunciat,
                String(pregunta.resposta_correcta),
                pregunta.unitat ?? null,
                pregunta.minimo === null || pregunta.minimo === undefined
                    ? null
                    : String(pregunta.minimo),
                pregunta.maximo === null || pregunta.maximo === undefined
                    ? null
                    : String(pregunta.maximo)
            ],
            conn
        ).then((resultat) => resultat.insertId);
    }

    findPreguntaInterna(id_turno, conn = null) {
        return this.consulta(
            `SELECT id_pregunta_idea, id_turno, id_pregunta, enunciat,
                    resposta_correcta, unitat, minimo, maximo
             FROM IDEA_PREGUNTA WHERE id_turno = ?`,
            [id_turno],
            conn
        ).then((files) => files[0] || null);
    }

    // ---- IDEA_RESPUESTA ---------------------------------------------------

    bloquejarRespostes(id_turno, conn) {
        return this.consulta(
            `SELECT ${COLUMNES_RESPOSTA} FROM IDEA_RESPUESTA
             WHERE id_turno = ? ORDER BY id_jugador FOR UPDATE`,
            [id_turno],
            conn
        );
    }

    findResposta(id_turno, id_jugador, conn = null) {
        return this.consulta(
            `SELECT ${COLUMNES_RESPOSTA} FROM IDEA_RESPUESTA
             WHERE id_turno = ? AND id_jugador = ?`,
            [id_turno, id_jugador],
            conn
        ).then((files) => files[0] || null);
    }

    insertResposta({ id_turno, id_jugador, valor_estimat, distancia }, conn) {
        return this.consulta(
            `INSERT INTO IDEA_RESPUESTA
             (id_turno, id_jugador, valor_estimat, distancia)
             VALUES (?, ?, ?, ?)`,
            [id_turno, id_jugador, String(valor_estimat), String(distancia)],
            conn
        ).then((resultat) => resultat.insertId);
    }

    // ---- Final de partida -------------------------------------------------

    marcarPartidaAcabada(codi_partida, conn) {
        return this.consulta(
            "UPDATE IDEA_PARTIDA SET estat = 'acabada' WHERE codi_partida = ? AND estat = 'en curs'",
            [codi_partida],
            conn
        ).then((resultat) => Number(resultat.affectedRows ?? 0));
    }
}

module.exports = {
    TornRepository,
    COLUMNES_TORN,
    COLUMNES_RESPOSTA
};
