// Puntuació per posició: 1r = 3, 2n = 2, 3r = 1, resta = 0.
// Resposta exacta: +2 punts addicionals.
const { aBigInt } = require('./bigint.js');

const PUNTS_PER_POSICIO = { 1: 3, 2: 2, 3: 1 };

// distancia = |valor_estimat - resposta_correcta|, calculada amb BigInt perquè
// PREGUNTA i RESPUESTA són BIGINT i restar-los com a Number perd precisió.
// Retorna null si algun dels dos valors no és un enter BIGINT vàlid.
function distanciaBigInt(valorEstimat, respostaCorrecta) {
    const estimat = aBigInt(valorEstimat);
    const correcta = aBigInt(respostaCorrecta);

    if (estimat === null || correcta === null) return null;
    return estimat >= correcta ? estimat - correcta : correcta - estimat;
}

/**
 * Calcula posició i punts de cada resposta.
 *
 * - distancia = |valor_estimat - resposta_correcta| (BigInt)
 * - posicio = 1 + nombre de respostes amb distancia estrictament menor
 *   (ranking de competició: 1, 2, 2, 4...). Els empats comparteixen posició
 *   i, per tant, punts.
 * - resposta exacta (distancia 0): +2 punts.
 *
 * @param {Array<{id_resposta:number, valor_estimat:number|string}>} respostes
 * @param {number|string} respostaCorrecta
 * @returns {Array<{id_resposta:number, posicio:number, punts:number}>}
 */
function calcularPunts(respostes, respostaCorrecta) {
    const ambDistancia = respostes.map((resposta) => ({
        id_resposta: resposta.id_resposta,
        distancia: distanciaBigInt(resposta.valor_estimat, respostaCorrecta)
    }));
    const ambValor = ambDistancia.filter((resposta) => resposta.distancia !== null);

    return ambDistancia.map((resposta) => {
        // Una fila sense valor vàlid es classifica darrere de totes les vàlides.
        const menors = resposta.distancia === null
            ? ambValor.length
            : ambValor.filter((altra) => altra.distancia < resposta.distancia).length;

        const posicio = menors + 1;
        let punts = PUNTS_PER_POSICIO[posicio] ?? 0;

        if (resposta.distancia === 0n) {
            punts += 2;
        }

        return { id_resposta: resposta.id_resposta, posicio, punts };
    });
}

module.exports = { calcularPunts, distanciaBigInt, PUNTS_PER_POSICIO };
