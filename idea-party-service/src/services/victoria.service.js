// D-06: la victòria i la classificació final del taulell es resolen al
// servidor, només en acabar la fase de daus d'un torn complet. Funció pura:
// no toca BD, Map ni sockets. Cap BIGINT entra aquí (posicions són enters).
const { ordenarPerId } = require("../utils/moviment.js");

function posicioSegura(valor) {
    const numero = Number(valor);
    return Number.isInteger(numero) ? numero : 0;
}

class VictoriaService {
    // `ultim_torn` = s'han exhaurit els torns configurats sense arribar a la
    // darrera casella: llavors guanya qui té la posició més alta.
    // Desempat sempre id_jugador ASC (D-02/D-06).
    resoldre({ jugadors = [], longitud, ultim_torn = false } = {}) {
        const preparats = ordenarPerId(jugadors).map((jugador) => ({
            id_jugador: Number(jugador.id_jugador),
            nom: jugador.nom ?? null,
            simbol: jugador.simbol ?? null,
            posicio: posicioSegura(jugador.posicio)
        }));

        // Classificació del taulell: millor posició primer, empat per id ASC.
        const classificacio = [...preparats].sort((a, b) => {
            if (b.posicio !== a.posicio) return b.posicio - a.posicio;
            return a.id_jugador - b.id_jugador;
        }).map((jugador) => ({ ...jugador }));

        const meta = Number(longitud);
        const enMeta = Number.isInteger(meta)
            ? preparats.filter((jugador) => jugador.posicio === meta)
            : [];
        let guanyador = null;
        if (enMeta.length > 0) {
            guanyador = { ...enMeta[0] }; // enMeta ja ve ordenat per id ASC
        } else if (ultim_torn && classificacio.length > 0) {
            guanyador = { ...classificacio[0] };
        }

        return {
            final: guanyador !== null,
            guanyador,
            classificacio
        };
    }
}

module.exports = { VictoriaService };
