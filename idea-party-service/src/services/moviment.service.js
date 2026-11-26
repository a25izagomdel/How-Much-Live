// Resolució del moviment i dels efectes d'una tirada. Cap escriptura a BD ni
// difusió: només calcula dades a partir de les caselles i jugadors bloquejats
// que li passa DauService dins de la transacció.
const { ErrorDomini } = require("../utils/app-error.js");
const { avancarPosicio, ordenarPerId } = require("../utils/moviment.js");
const {
    REGISTRE,
    obtenirEfecte,
    effecteProbable
} = require("../utils/efectes.js");

const MAX_TIRADES = 3;

function limitarTirades(quantitat) {
    return Math.min(MAX_TIRADES, Math.max(0, Math.trunc(quantitat)));
}

// La casella on cau el dau és l'única que pot disparar un efecte. Les caselles
// vénen bloquejades de la BD; un codi desconegut es tracta com a casella normal.
function codiEfecteCasella(caselles, posicio) {
    const casella = (caselles || []).find(
        (item) => Number(item.numero) === Number(posicio) && item.tipus === "especial"
    );
    return casella?.codi_efecte ?? null;
}

class MovimentService {
    constructor({ registre = REGISTRE, randomInt, maxTirades = MAX_TIRADES } = {}) {
        this.registre = registre;
        this.randomInt = randomInt || ((max) => require("node:crypto").randomInt(max));
        this.maxTirades = maxTirades;
    }

    triarObjectiu(parametres, id_jugador, jugadors) {
        const candidats = ordenarPerId(jugadors).filter(
            (jugador) => jugador.id_jugador !== id_jugador
        );
        if (candidats.length === 0) return null;
        if (parametres.objectiu === "líder") {
            return candidats.reduce((millor, jugador) => (
                jugador.posicio > millor.posicio ? jugador : millor
            ), candidats[0]);
        }
        const mostra = Number(this.randomInt(candidats.length));
        return candidats[mostra >= 0 && mostra < candidats.length ? mostra : 0];
    }

    // Retorna posicions finals, efecte resolt (si n'hi ha) i el nou dret a
    // tirades. L'efecte de modalitat no s'acumula: WS substitueix el marcador.
    resoldre({
        id_jugador,
        valor,
        longitud,
        posicio_from,
        jugadors = [],
        tirades_pendents = 0,
        codi_efecte = null
    } = {}) {
        if (!Number.isInteger(valor) || valor < 1) {
            throw new ErrorDomini("NO_DICE_RIGHT", 400, "Valor de dau no vàlid");
        }
        const origen = Number(posicio_from);
        if (!Number.isInteger(origen)) {
            throw new ErrorDomini("NO_DICE_RIGHT", 409, "Posició del jugador no disponible");
        }

        const posicioDau = avancarPosicio(origen, valor, longitud);
        const moviments = [{
            id_jugador,
            posicio_from: origen,
            posicio_to: posicioDau
        }];

        const resultat = {
            posicio_from: origen,
            posicio_to: posicioDau,
            moviments,
            efecte: null,
            deltaTirades: 0,
            tirades_restants: limitarTirades(Number(tirades_pendents) - 1),
            modalitat: null
        };

        if (!codi_efecte) return resultat;
        const efecte = obtenirEfecte(codi_efecte, this.registre);
        if (!efecte || !effecteProbable(efecte, this.randomInt)) return resultat;

        const { tipus, parametres, sentit } = efecte;
        const afectats = [];
        let posicioFinal = posicioDau;

        if (tipus === "moviment" || tipus === "moviment_altre") {
            // El sentit del catàleg és autoritatiu: "negatiu" retrocedeix.
            // El clamp final manté la posició dins 1..longitud.
            const passos = Math.abs(Number(parametres.caselles || 0)) *
                (sentit === "negatiu" ? -1 : 1);
            const objectiu = tipus === "moviment"
                ? jugadors.find((jugador) => jugador.id_jugador === id_jugador)
                : this.triarObjectiu(parametres, id_jugador, jugadors);
            if (objectiu && Number.isInteger(Number(objectiu.posicio))) {
                const desti = avancarPosicio(Number(objectiu.posicio), passos, longitud);
                if (objectiu.id_jugador === id_jugador) {
                    // Un sol moviment difós per a la fitxa que tira: el dau i
                    // l'efecte es composa abans de desar i d'emetre.
                    moviments[moviments.length - 1].posicio_to = desti;
                    posicioFinal = desti;
                } else {
                    moviments.push({
                        id_jugador: objectiu.id_jugador,
                        posicio_from: Number(objectiu.posicio),
                        posicio_to: desti
                    });
                }
                afectats.push(objectiu.id_jugador);
            }
        } else if (tipus === "tirada") {
            const quantitat = Number(parametres.tirades || 0);
            resultat.deltaTirades = sentit === "negatiu" ? -quantitat : quantitat;
            afectats.push(id_jugador);
        } else if (tipus === "pregunta") {
            // No hi ha cua de preguntes extra en aquesta fase: es marca com a
            // modalitat per a la següent pregunta (D-09: durada d'una pregunta).
            resultat.modalitat = "pregunta_extra";
            afectats.push(id_jugador);
        } else if (tipus === "modalitat") {
            resultat.modalitat = typeof parametres.modalitat === "string"
                ? parametres.modalitat
                : null;
            afectats.push(id_jugador);
        }

        resultat.tirades_restants = limitarTirades(
            Number(tirades_pendents) - 1 + resultat.deltaTirades
        );
        // La darrera posició d'aquest jugador és la del dau llevat que l'efecte
        // l'hagi desplaçat directament; sempre dins [1, longitud] per clamp.
        resultat.posicio_to = posicioFinal;
        resultat.efecte = {
            codi_efecte: efecte.codi_efecte,
            tipus: efecte.tipus,
            parametres: { ...parametres },
            sentit: efecte.sentit,
            afectats
        };
        return resultat;
    }
}

module.exports = {
    MovimentService,
    MAX_TIRADES,
    limitarTirades,
    codiEfecteCasella
};
