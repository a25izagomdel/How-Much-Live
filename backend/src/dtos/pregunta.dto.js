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

//valida cada pregunta del JSON i retorna { valid, errors }
function validarPregunta(pregunta) {
    const errors = [];

    // 1. Comprovem les regles bàsiques amb el teu CrearPreguntaDTO
    const resultat = CrearPreguntaDTO.safeParse(pregunta);
    if (!resultat.success) {
        resultat.error.issues.forEach(issue => {
            errors.push(`${issue.path.join('.')}: ${issue.message}`);
        });
    }

    // 2. Comprovem la coherència del rang (minimo <= resposta_correcta <= maximo)
    if (pregunta && typeof pregunta === "object") {
        if (pregunta.minimo > pregunta.maximo) {
            errors.push("El valor 'minimo' no pot ser més gran que 'maximo'");
        }
        if (pregunta.resposta_correcta < pregunta.minimo || pregunta.resposta_correcta > pregunta.maximo) {
            errors.push("La 'resposta_correcta' ha d'estar entre 'minimo' i 'maximo'");
        }
    }

    return {
        valid: errors.length === 0,
        errors
    };
}

module.exports = {
    CrearPreguntaDTO,
    ActualitzarPreguntaDTO,
    PreguntaResponseDTO,
    validarPregunta
};