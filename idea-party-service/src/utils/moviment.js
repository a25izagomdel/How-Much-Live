// D-05: el taulell és sempre 1..longitud. Qualsevol moviment es talla a la
// darrera casella (clamp), mai rebota ni surt del rang.
function clampPosicio(posicio, longitud) {
    if (!Number.isInteger(posicio) || !Number.isInteger(longitud) || longitud < 1) {
        throw new Error("Posició o longitud de taulell no vàlida");
    }
    return Math.min(longitud, Math.max(1, posicio));
}

function avancarPosicio(posicio, passos, longitud) {
    if (!Number.isInteger(passos)) {
        throw new Error("Passos de moviment no vàlids");
    }
    return clampPosicio(posicio + passos, longitud);
}

// Ordre determinista de jugadors: id_jugador ASC. És la regla de desempat de
// D-02/D-06 i la que fixa qui té el torn de dau.
function ordenarPerId(jugadors) {
    return [...jugadors].sort((a, b) => Number(a.id_jugador) - Number(b.id_jugador));
}

module.exports = { clampPosicio, avancarPosicio, ordenarPerId };
