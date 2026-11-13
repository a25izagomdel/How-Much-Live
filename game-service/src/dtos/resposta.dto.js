const { z } = require("zod");

// El client només envia el valor estimat; posicio i punts els calcula el servidor.
const CrearRespostaDTO = z.object({
    id_participant: z.number().int().positive(),

    id_ronda: z.number().int().positive(),

    valor_estimat: z.number().int()
});

const ActualitzarRespostaDTO = z.object({
    valor_estimat: z.number().int()
});

function RespostaResponseDTO(resposta) {
    return {
        id_resposta: resposta.id_resposta,
        id_participant: resposta.id_participant,
        id_ronda: resposta.id_ronda,
        valor_estimat: resposta.valor_estimat,
        posicio: resposta.posicio,
        punts: resposta.punts
    };
}

module.exports = {
    CrearRespostaDTO,
    ActualitzarRespostaDTO,
    RespostaResponseDTO
};
