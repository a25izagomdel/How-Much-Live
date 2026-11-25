// D-04: dau de 6 cares generat sempre al servidor. El generador és injectable
// a les proves; el client només envia la petició ROLL_DICE, mai el valor.
const CARES_DAU = 6;

function generarValorDau(randomInt) {
    const mostra = Number(randomInt(CARES_DAU));
    if (!Number.isInteger(mostra) || mostra < 0 || mostra >= CARES_DAU) {
        throw new Error("Generador de dau fora de rang");
    }
    return mostra + 1;
}

function valorDauValid(valor) {
    return Number.isInteger(valor) && valor >= 1 && valor <= CARES_DAU;
}

module.exports = { CARES_DAU, generarValorDau, valorDauValid };
