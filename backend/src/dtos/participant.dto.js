const { z } = require("zod");

const CrearParticipantDTO = z.object({
    nom: z.string().min(1).max(100),

    codi_partida: z.string().min(1).max(50)
});

const ActualitzarParticipantDTO = z.object({
    nom: z.string().min(1).max(100)
});

function ParticipantResponseDTO(participant) {
    return {
        id_participant: participant.id_participant,
        nom: participant.nom,
        codi_partida: participant.codi_partida
    };
}

module.exports = {
    CrearParticipantDTO,
    ActualitzarParticipantDTO,
    ParticipantResponseDTO
};
