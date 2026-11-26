const { z } = require("zod");

const CrearPartidaDTO = z.object({
    estat: z.enum(["esperant", "en curs", "acabada"])
        .default("esperant"),

    codi_partida: z.string().min(1).max(50),

    data_inici: z.iso.date().nullable().optional(),

    id_categoria: z.number().int().positive(),

    num_rondas: z.number().int().positive(),

    num_participants: z.number().int().positive()
});

const ActualitzarPartidaDTO = z.object({
    id_categoria: z.number().int().positive(),

    num_rondas: z.number().int().positive().max(50),

    num_participants: z.number().int().positive().max(50),

    preguntes_ids: z.array(z.number().int().positive()).optional()
});

function PartidaResponseDTO(partida) {
    return {
        id_partida: partida.id_partida,
        estat: partida.estat,
        codi_partida: partida.codi_partida,
        data_inici: partida.data_inici,
        id_categoria: partida.id_categoria,
        num_rondas: partida.num_rondas,
        num_participants: partida.num_participants
    };
}

module.exports = { CrearPartidaDTO, ActualitzarPartidaDTO, PartidaResponseDTO };
