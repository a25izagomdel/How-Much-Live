const { z } = require("zod");


const CrearPreguntaDTO = z.object({
    enunciat: z.string().min(1).max(1000),
    resposta_correcta: z.number().int("La resposta correcta ha de ser un número enter"),
    unitat: z.string().max(50),
    minimo: z.number().int(),
    maximo: z.number().int(),
    id_categoria: z.number().int().positive()
});


const ActualitzarPreguntaDTO = z.object({
    enunciat: z.string().min(1).max(1000),
    resposta_correcta: z.number().int(),
    unitat: z.string().max(50),
    minimo: z.number().int(),
    maximo: z.number().int(),
    id_categoria: z.number().int().positive()
});


function PreguntaResponseDTO(pregunta) {
    return {
        id_pregunta: pregunta.id_pregunta,
        enunciat: pregunta.enunciat,
        resposta_correcta: pregunta.resposta_correcta,
        unitat: pregunta.unitat,
        minimo: pregunta.minimo,
        maximo: pregunta.maximo,
        id_categoria: pregunta.id_categoria
    };
}

module.exports = {
    CrearPreguntaDTO,
    ActualitzarPreguntaDTO,
    PreguntaResponseDTO
};