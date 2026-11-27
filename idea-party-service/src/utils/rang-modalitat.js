// Aplica la modalitat de rang ampliat (B3): eixampla el rang de la pregunta
// per fer-la més difícil i desplaça el centre expandint més un extrem.
// Càlcul determinista amb BigInt; no muta l'objecte original.
const { aBigInt } = require("./bigint.js");

const MODALITAT_RANG_AMPLIAT = "rang_ampliat";

function aplicarRangAmpliat(pregunta) {
    if (!pregunta || typeof pregunta !== "object") return pregunta;
    const min = aBigInt(pregunta.minimo);
    const max = aBigInt(pregunta.maximo);
    if (min === null || max === null) return { ...pregunta };
    if (max < min) return { ...pregunta };

    const span = max - min;
    const extra = span > 0n ? span : 1n;
    const idRaw = pregunta.id_pregunta;
    const id = typeof idRaw === "bigint"
        ? idRaw
        : (typeof idRaw === "number" && Number.isInteger(idRaw) ? BigInt(idRaw) : aBigInt(idRaw));
    const parell = id !== null ? id % 2n === 0n : true;
    // Parell: més expansió a l'esquerra; senar: més a la dreta.
    const esquerra = parell ? 2n * extra : extra;
    const dreta = parell ? extra : 2n * extra;

    return {
        ...pregunta,
        minimo: (min - esquerra).toString(),
        maximo: (max + dreta).toString()
    };
}

function aplicarModalitatPregunta(pregunta, modalitat) {
    if (modalitat === MODALITAT_RANG_AMPLIAT) {
        return aplicarRangAmpliat(pregunta);
    }
    return pregunta;
}

module.exports = {
    MODALITAT_RANG_AMPLIAT,
    aplicarRangAmpliat,
    aplicarModalitatPregunta
};
