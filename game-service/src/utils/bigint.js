// Els camps resposta_correcta/minimo/maximo són BIGINT a database/init.sql.
// JavaScript només representa amb precisió fins a Number.MAX_SAFE_INTEGER, així
// que s'accepta també la representació en cadena i es valida amb BigInt.
const LIMIT_BIGINT = {
    min: -9223372036854775808n,
    max: 9223372036854775807n
};

function aBigInt(valor) {
    if (valor === null || valor === undefined || valor === '') return null;
    const esEnter = (typeof valor === 'number' && Number.isInteger(valor)) ||
        (typeof valor === 'string' && /^-?\d+$/.test(valor.trim()));
    if (!esEnter) return null;

    try {
        const numero = BigInt(valor);
        return numero >= LIMIT_BIGINT.min && numero <= LIMIT_BIGINT.max ? numero : null;
    } catch {
        return null;
    }
}

module.exports = { aBigInt, LIMIT_BIGINT };
