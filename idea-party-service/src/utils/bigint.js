// BIGINT segur per a IDEA PARTY. Còpia pròpia: cap import de game-service.
// El client envia sempre cadenes decimals; mysql2 retorna BIGINT com a cadena
// gràcies a bigNumberStrings. Number() no s'usa en cap comparació.
const LIMIT_BIGINT = Object.freeze({
    min: -9223372036854775808n,
    max: 9223372036854775807n
});

// Només accepta cadenes decimal signades dins del rang BIGINT. Rebutja nombres,
// decimals, notació exponencial, espais interns i valors fora de 64 bits.
function aBigInt(valor) {
    if (typeof valor !== "string") return null;
    // Cadena decimal canònica: ni espais, ni signe +, ni notació exponencial.
    if (!/^-?\d+$/.test(valor)) return null;

    try {
        const numero = BigInt(valor);
        return numero >= LIMIT_BIGINT.min && numero <= LIMIT_BIGINT.max
            ? numero
            : null;
    } catch {
        return null;
    }
}

// Serialitzador: BigInt → cadena decimal exacta. Cap pas intermedi per Number.
function aDecimal(valor) {
    if (valor === null || valor === undefined) return null;
    const numero = typeof valor === "bigint" ? valor : aBigInt(valor);
    return numero === null ? null : numero.toString();
}

// distancia = |valor_estimat - resposta_correcta|, amb BigInt. Retorna null si
// algun operand és invàlid o si la resta excedeix BIGINT signat (desbordament).
function distanciaBigInt(valorEstimat, respostaCorrecta) {
    const estimat = aBigInt(valorEstimat);
    const correcta = aBigInt(respostaCorrecta);
    if (estimat === null || correcta === null) return null;

    const distancia = estimat >= correcta ? estimat - correcta : correcta - estimat;
    return distancia <= LIMIT_BIGINT.max ? distancia : null;
}

// Comparador BigInt per ordenar: -1, 0 o 1. Els valors null van al final.
function compararDecimals(a, b) {
    const esquerra = aBigInt(a);
    const dreta = aBigInt(b);
    if (esquerra === null && dreta === null) return 0;
    if (esquerra === null) return 1;
    if (dreta === null) return -1;
    return esquerra < dreta ? -1 : (esquerra > dreta ? 1 : 0);
}

module.exports = {
    LIMIT_BIGINT,
    aBigInt,
    aDecimal,
    distanciaBigInt,
    compararDecimals
};
