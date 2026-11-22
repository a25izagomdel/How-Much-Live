const { z } = require("zod");
const { aBigInt } = require("../utils/bigint.js");

const LIMIT_SAFE = {
    min: BigInt(Number.MIN_SAFE_INTEGER),
    max: BigInt(Number.MAX_SAFE_INTEGER)
};

// El client només envia el valor estimat; posicio i punts els calcula el servidor.
// RESPUESTA.valor_estimat és BIGINT: s'accepta un número enter segur o una cadena
// decimal (per sobre de 2^53), i es valida amb BigInt sense convertir la cadena
// a Number. Els números insegurs es rebutgen perquè ja han perdut precisió.
const enterBigInt = (camp) => z.union([
    z.number().int(`${camp} ha de ser un enter`)
        .refine(
            (valor) => Number.isSafeInteger(valor),
            `${camp} ha de ser un enter segur; usa una cadena decimal per a valors molt grans`
        ),
    z.string().regex(/^-?\d+$/, `${camp} ha de ser un enter`)
]).refine((valor) => aBigInt(valor) !== null, {
    message: `${camp} ha d'estar dins del rang BIGINT (64 bits).`
});

const ValorEstimatDTO = z.object({
    valor_estimat: enterBigInt('valor_estimat')
});

const CrearRespostaDTO = ValorEstimatDTO.extend({
    id_participant: z.number().int().positive(),

    id_ronda: z.number().int().positive()
});

const ActualitzarRespostaDTO = ValorEstimatDTO;

// mysql2 pot retornar BIGINT com a cadena. Cap als clients (Vue/Unity) un valor
// dins del rang segur continua sent number; només els valors enormes surten com
// a cadena decimal per no perdre precisió en JSON.
function valorEstimatPublic(valor) {
    if (valor === null || valor === undefined) return null;

    // BigInt ja és exacte: només cal decidir si cap en un number segur.
    if (typeof valor === 'bigint') {
        return valor >= LIMIT_SAFE.min && valor <= LIMIT_SAFE.max
            ? Number(valor)
            : valor.toString();
    }

    const numero = aBigInt(valor);
    if (numero === null) return valor;

    return numero >= LIMIT_SAFE.min && numero <= LIMIT_SAFE.max
        ? Number(numero)
        : numero.toString();
}

function RespostaResponseDTO(resposta) {
    return {
        id_resposta: resposta.id_resposta,
        id_participant: resposta.id_participant,
        id_ronda: resposta.id_ronda,
        valor_estimat: valorEstimatPublic(resposta.valor_estimat),
        posicio: resposta.posicio,
        punts: resposta.punts
    };
}

module.exports = {
    CrearRespostaDTO,
    ActualitzarRespostaDTO,
    RespostaResponseDTO,
    valorEstimatPublic
};
