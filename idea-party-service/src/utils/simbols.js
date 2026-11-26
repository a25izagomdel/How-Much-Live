// D-10: conjunt tancat de símbols. L'ordre és fix; la baralla es fa al servidor
// amb un randomInt injectable per poder reproduir proves sense aleatorietat.
const SIMBOLS = Object.freeze(["🚀", "🪐", "⭐", "🌙", "🎲", "🎯", "🧠", "🔥"]);

const MAX_JUGADORS = SIMBOLS.length; // 8 jugadors màxim per sala.

function randomIntPerDefecte(max) {
    // Evitam require() condicionals: crypto.randomInt està disponible a Node 18+.
    return require("node:crypto").randomInt(max);
}

// Baralla Fisher–Yates sobre una còpia i retorna tants símbols com jugadors.
// Cada jugador rep un símbol únic; si se'n demanen massa, falla explícitament.
function assignarSimbols(quantitat, randomInt = randomIntPerDefecte) {
    if (!Number.isInteger(quantitat) || quantitat < 1 || quantitat > MAX_JUGADORS) {
        throw new RangeError(`Nombre de jugadors fora de rang: ${quantitat}`);
    }

    const baralla = [...SIMBOLS];
    for (let i = baralla.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [baralla[i], baralla[j]] = [baralla[j], baralla[i]];
    }
    return baralla.slice(0, quantitat);
}

module.exports = { SIMBOLS, MAX_JUGADORS, assignarSimbols };
