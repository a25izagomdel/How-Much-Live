// Classificació determinista d'una pregunta tancada (D-02 i D-03).
// Funció pura: no toca BD, Map ni sockets. Les distàncies són cadenes decimals
// i es comparen amb BigInt; mai s'ordenen amb Number.
const { aBigInt, compararDecimals, aDecimal } = require("./bigint.js");

// D-02: distancia ASC, id_jugador ASC. D-03 opció B: amb >=3 jugadors, tall al
// tercer i tothom amb distancia <= tall rep tirada (empats inclosos). Amb <3
// jugadors totals, només el més proper rep tirada. L'encert exacte suma +1.
function classificar(respostes = []) {
    const preparades = respostes.map((resposta) => ({
        ...resposta,
        valorBig: aBigInt(resposta.distancia)
    }));

    preparades.sort((a, b) => {
        const perDistancia = compararDecimals(a.distancia, b.distancia);
        if (perDistancia !== 0) return perDistancia;
        return a.id_jugador - b.id_jugador;
    });

    const valid = preparades.filter((resposta) => resposta.valorBig !== null);
    // Regla: amb <3 jugadors totals a la ronda, només el més proper rep tirada.
    // Amb >=3 es manté D-03 opció B (tall del tercer, empats al tall inclosos).
    const menysDeTres = preparades.length < 3;
    const tercer = valid[2] || valid[valid.length - 1] || null;
    const tall = tercer ? tercer.valorBig : null;
    const guanyadorUnic = menysDeTres ? (valid[0] || null) : null;

    return preparades.map((resposta, index) => {
        const distancia = aDecimal(resposta.distancia);
        const posicio = resposta.valorBig === null
            ? null
            : 1 + valid.filter((altra) => altra.valorBig < resposta.valorBig).length;
        const teTirada = resposta.valorBig !== null && (
            menysDeTres
                ? resposta === guanyadorUnic
                : (tall !== null && resposta.valorBig <= tall)
        );
        const quantitat = teTirada ? (resposta.valorBig === 0n ? 2 : 1) : 0;

        return {
            id_jugador: resposta.id_jugador,
            nom: resposta.nom ?? null,
            simbol: resposta.simbol ?? null,
            valor_estimat: aDecimal(resposta.valor_estimat),
            distancia,
            posicio,
            ordre: index + 1,
            teTirada,
            quantitat
        };
    });
}

// Projectacions públiques: top3 és com a màxim 3 entrades (podi), mentre que
// tirades és la llista autoritativa i pot contenir més jugadors per un empat.
function projectarResultats(classificats) {
    return {
        distancies: classificats.map((jugador) => ({
            id_participant: jugador.id_jugador,
            nom: jugador.nom,
            simbol: jugador.simbol,
            valor_estimat: jugador.valor_estimat,
            distancia: jugador.distancia,
            posicio: jugador.posicio,
            haRespost: jugador.distancia !== null
        })),
        top3: classificats
            .filter((jugador) => jugador.ordre <= 3 && jugador.distancia !== null)
            .map((jugador) => ({
                id_participant: jugador.id_jugador,
                nom: jugador.nom,
                posicio: jugador.posicio,
                distancia: jugador.distancia
            })),
        tirades: classificats
            .filter((jugador) => jugador.quantitat > 0)
            .map((jugador) => ({
                id_participant: jugador.id_jugador,
                quantitat: jugador.quantitat
            }))
    };
}

module.exports = { classificar, projectarResultats };
