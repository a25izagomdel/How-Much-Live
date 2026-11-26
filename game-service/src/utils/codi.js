// Generador del codi públic de sala: 4 caràcters en majúscules, amb la mateixa
// forma que fe servir routes.js abans d'extreure'l aquí. Si Math.random()
// produeix una cadena curta, es torna a generar fins a tenir exactament 4.
const MAX_INTENTS_CODI = 20;

function generarCodiPartida() {
    let codi = "";
    while (codi.length < 4) {
        codi = Math.random().toString(36).slice(2, 6).toUpperCase();
    }
    return codi;
}

module.exports = { generarCodiPartida, MAX_INTENTS_CODI };
