// Registre central d'efectes (§4 d'IDEA_PARTY.md). No és una taula SQL: les
// caselles només desenen un codi i aquí es valida la configuració amb zod.
// Un codi desconegut o una casella sense codi no produeix cap esdeveniment.
const { z } = require("zod");
const dadesEfectes = require("../data/efectes.json");

const EfecteDTO = z.object({
    codi_efecte: z.string().trim().min(1).max(40),
    tipus: z.enum(["moviment", "moviment_altre", "tirada", "pregunta", "modalitat"]),
    parametres: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])),
    probabilitat: z.number().min(0).max(1),
    sentit: z.enum(["positiu", "negatiu"])
}).strict();

function carregarRegistre(entrades = dadesEfectes) {
    if (!Array.isArray(entrades)) {
        throw new Error("El registre d'efectes ha de ser una llista");
    }
    const registre = new Map();
    for (const entrada of entrades) {
        const validat = EfecteDTO.safeParse(entrada);
        if (!validat.success) {
            throw new Error("Configuració d'efectes no vàlida");
        }
        if (registre.has(validat.data.codi_efecte)) {
            throw new Error("Codi d'efecte duplicat");
        }
        registre.set(validat.data.codi_efecte, validat.data);
    }
    return registre;
}

const REGISTRE = carregarRegistre();

function obtenirEfecte(codi_efecte, registre = REGISTRE) {
    if (typeof codi_efecte !== "string" || !codi_efecte) return null;
    return registre.get(codi_efecte) || null;
}

// La probabilitat es resol al servidor amb el mateix generador injectable que
// el dau: cap client pot triar si l'efecte s'aplica ni quin efecte s'aplica.
function effecteProbable(efecte, randomInt) {
    if (!efecte) return false;
    if (efecte.probabilitat <= 0) return false;
    if (efecte.probabilitat >= 1) return true;
    const mostra = randomInt(1000);
    return Number.isInteger(mostra) && mostra >= 0 && mostra < Math.round(efecte.probabilitat * 1000);
}

module.exports = {
    EfecteDTO,
    carregarRegistre,
    obtenirEfecte,
    effecteProbable,
    REGISTRE,
    CODIS_EFECTE: Object.freeze([...REGISTRE.keys()])
};
