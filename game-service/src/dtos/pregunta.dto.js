const { z } = require('zod');
const { aBigInt } = require('../utils/bigint.js');

// BIGINT segur: s'accepta un número enter o una cadena decimal dins del rang
// signat de 64 bits, sense convertir valors grans a Number (pèrdua de precisió).
const enterBigInt = (camp) => z.union([
    z.number().int(`${camp} ha de ser un enter`),
    z.string().regex(/^-?\d+$/, `${camp} ha de ser un enter`)
]).refine((valor) => aBigInt(valor) !== null, {
    message: `${camp} ha d'estar dins del rang BIGINT (64 bits).`
});

const CrearPreguntaDTO = z.object({
    enunciat: z.string().trim()
        .min(1, 'enunciat no pot estar buit')
        .max(1000, 'enunciat no pot superar els 1000 caràcters'),
    resposta_correcta: enterBigInt('resposta_correcta'),
    unitat: z.string().max(50, 'unitat no pot superar els 50 caràcters').nullish(),
    minimo: enterBigInt('minimo').nullish(),
    maximo: enterBigInt('maximo').nullish(),
    id_categoria: z.number().int().positive('id_categoria ha de ser un enter positiu'),
    imagen_url: z.string().max(500).nullish(),
    imagen_keyword: z.string().max(150).nullish(),
    imagen_alt: z.string().max(255).nullish()
}).superRefine((dades, ctx) => {
    const { minimo, maximo, resposta_correcta } = dades;
    const min = aBigInt(minimo);
    const max = aBigInt(maximo);
    const resposta = aBigInt(resposta_correcta);

    if (min !== null && max !== null && min > max) {
        ctx.addIssue({ code: 'custom', path: ['minimo'], message: 'minimo no pot ser més gran que maximo.' });
    }
    if (resposta !== null) {
        if (min !== null && resposta < min) {
            ctx.addIssue({ code: 'custom', path: ['resposta_correcta'], message: 'resposta_correcta ha d\'estar entre minimo i maximo.' });
        }
        if (max !== null && resposta > max) {
            ctx.addIssue({ code: 'custom', path: ['resposta_correcta'], message: 'resposta_correcta ha d\'estar entre minimo i maximo.' });
        }
    }
});

const ActualitzarPreguntaDTO = CrearPreguntaDTO;

function PreguntaResponseDTO(pregunta) {
    return {
        id_pregunta: pregunta.id_pregunta,
        enunciat: pregunta.enunciat,
        resposta_correcta: pregunta.resposta_correcta,
        unitat: pregunta.unitat ?? null,
        minimo: pregunta.minimo ?? null,
        maximo: pregunta.maximo ?? null,
        id_categoria: pregunta.id_categoria,
        imagen_url: pregunta.imagen_url ?? null,
        imagen_keyword: pregunta.imagen_keyword ?? null,
        imagen_alt: pregunta.imagen_alt ?? null,
        nom_categoria: pregunta.categoria?.nom_categoria ?? null
    };
}

// DTO públic: mateixos camps que el de resposta llevat de la solució. El banc
// de preguntes és consultable per tothom, però resposta_correcta només s'ha
// d'exposar a les rutes d'administració i d'exportació.
function PreguntaPublicDTO(pregunta) {
    const { resposta_correcta, ...publica } = PreguntaResponseDTO(pregunta);
    return publica;
}

// Valida una pregunta importada i retorna { valid, errors } (RAD-5).
function validarPregunta(pregunta) {
    if (!pregunta || typeof pregunta !== 'object' || Array.isArray(pregunta)) {
        return { valid: false, errors: ['La pregunta ha de ser un objecte.'] };
    }

    const errors = [];
    const resultat = CrearPreguntaDTO.safeParse(pregunta);
    if (!resultat.success) {
        resultat.error.issues.forEach((issue) => {
            errors.push(`${issue.path.join('.') || 'pregunta'}: ${issue.message}`);
        });
    }

    return { valid: errors.length === 0, errors };
}

// Construeix el registre net que es desa a la BD a partir d'una pregunta validada.
function normalitzarPregunta(pregunta) {
    const netejaText = (valor) => valor === undefined || valor === null || valor === ''
        ? null
        : String(valor).trim();
    const netejaEnter = (valor) => valor === undefined || valor === null || valor === ''
        ? null
        : (typeof valor === 'string' ? valor.trim() : valor);

    return {
        enunciat: String(pregunta.enunciat).trim(),
        resposta_correcta: netejaEnter(pregunta.resposta_correcta),
        unitat: netejaText(pregunta.unitat),
        minimo: netejaEnter(pregunta.minimo),
        maximo: netejaEnter(pregunta.maximo),
        id_categoria: Number(pregunta.id_categoria),
        imagen_url: netejaText(pregunta.imagen_url),
        imagen_keyword: netejaText(pregunta.imagen_keyword),
        imagen_alt: netejaText(pregunta.imagen_alt)
    };
}

const CrearCategoriaImportDTO = z.object({
    id_categoria: z.number().int().positive().optional(),
    nom_categoria: z.string().trim().min(1).max(100)
});

module.exports = {
    CrearPreguntaDTO,
    ActualitzarPreguntaDTO,
    CrearCategoriaImportDTO,
    PreguntaResponseDTO,
    PreguntaPublicDTO,
    validarPregunta,
    normalitzarPregunta
};
