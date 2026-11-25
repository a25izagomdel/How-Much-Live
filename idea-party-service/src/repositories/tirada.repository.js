// Repositori de tirades de Fase 4. Hereta l'ordre de bloqueig de TornRepository
// (PARTIDA → TABLERO → CASILLA → JUGADOR → TURNO → RESPUESTA). No crea cap
// taula nova: la posició viu a IDEA_JUGADOR i la modalitat a IDEA_TURNO.
const { TornRepository } = require("./torn.repository.js");

class TiradaRepository extends TornRepository {
    desarPosicio(id_jugador, posicio, conn) {
        return this.consulta(
            "UPDATE IDEA_JUGADOR SET posicio = ? WHERE id_jugador = ?",
            [Number(posicio), Number(id_jugador)],
            conn
        ).then((resultat) => Number(resultat.affectedRows ?? 0));
    }
}

module.exports = { TiradaRepository };
