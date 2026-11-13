const { z } = require("zod");

const ESTATS_RONDA = ["en espera", "oberta", "tancada"];

const CrearRondaDTO = z.object({
    nombre_ronda: z.number().int().positive(),

    estat: z.enum(ESTATS_RONDA).default("en espera"),

    codi_partida: z.string().min(1).max(50),

    id_pregunta: z.number().int().positive()
});

const ActualitzarEstatRondaDTO = z.object({
    estat: z.enum(ESTATS_RONDA)
});

function RondaResponseDTO(ronda) {
    return {
        id_ronda: ronda.id_ronda,
        nombre_ronda: ronda.nombre_ronda,
        estat: ronda.estat,
        codi_partida: ronda.codi_partida,
        id_pregunta: ronda.id_pregunta
    };
}

module.exports = {
    ESTATS_RONDA,
    CrearRondaDTO,
    ActualitzarEstatRondaDTO,
    RondaResponseDTO
};
