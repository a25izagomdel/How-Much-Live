const { z } = require("zod");

// Query pública del catàleg. .strict() rebutja paràmetres no previstos.
const CatalogQueryDTO = z.object({
    categoria: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    offset: z.coerce.number().int().min(0).default(0)
}).strict();

// Barrera explícita: cap DTO públic de catàleg pot portar la solució.
function PreguntaCatalogDTO(pregunta) {
    return {
        id_pregunta: pregunta.id_pregunta,
        enunciat: pregunta.enunciat,
        unitat: pregunta.unitat ?? null,
        minimo: pregunta.minimo ?? null,
        maximo: pregunta.maximo ?? null,
        id_categoria: pregunta.id_categoria ?? null,
        nom_categoria: pregunta.nom_categoria ?? null
    };
}

module.exports = { CatalogQueryDTO, PreguntaCatalogDTO };
