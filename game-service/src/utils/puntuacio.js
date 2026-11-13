// Puntuació per posició: 1r = 3, 2n = 2, 3r = 1, resta = 0.
// Resposta exacta: +2 punts addicionals.
const PUNTS_PER_POSICIO = { 1: 3, 2: 2, 3: 1 };

/**
 * Calcula posició i punts de cada resposta.
 *
 * - distancia = |valor_estimat - resposta_correcta|
 * - posicio = 1 + nombre de respostes amb distancia estrictament menor
 *   (ranking de competició: 1, 2, 2, 4...). Els empats comparteixen posició
 *   i, per tant, punts.
 * - resposta exacta (distancia 0): +2 punts.
 *
 * @param {Array<{id_resposta:number, valor_estimat:number}>} respostes
 * @param {number} respostaCorrecta
 * @returns {Array<{id_resposta:number, posicio:number, punts:number}>}
 */
function calcularPunts(respostes, respostaCorrecta) {
    const ambDistancia = respostes.map((resposta) => ({
        id_resposta: resposta.id_resposta,
        distancia: Math.abs(resposta.valor_estimat - respostaCorrecta)
    }));

    return ambDistancia.map((resposta) => {
        const menors = ambDistancia.filter(
            (altra) => altra.distancia < resposta.distancia
        ).length;

        const posicio = menors + 1;
        let punts = PUNTS_PER_POSICIO[posicio] ?? 0;

        if (resposta.distancia === 0) {
            punts += 2;
        }

        return { id_resposta: resposta.id_resposta, posicio, punts };
    });
}

module.exports = { calcularPunts, PUNTS_PER_POSICIO };
