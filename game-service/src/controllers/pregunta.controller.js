const preguntaService = require('../services/pregunta.service.js');
const {
    CrearPreguntaDTO,
    ActualitzarPreguntaDTO,
    PreguntaResponseDTO,
    PreguntaPublicDTO
} = require('../dtos/pregunta.dto.js');
const { enviarError } = require('../utils/http-error.js');
const AppError = require('../utils/app-error.js');

// Funció a nivell de mòdul: Express crida els mètodes del controlador sense
// enllaçar `this`, així que qualsevol ajuda ha de ser independent de `this`.
function exigirFitxer(req, extensio) {
    if (!req.file) {
        throw new AppError(400, `Cal adjuntar un fitxer ${extensio} amb el camp 'fitxer'.`);
    }
}

function parseIdPositiu(rawId) {
    const id = Number(rawId);
    if (!Number.isInteger(id) || id <= 0) {
        throw new AppError(400, "L'identificador de pregunta ha de ser un enter positiu.");
    }
    return id;
}

class PreguntaController {
    async getAll(req, res) {
        try {
            const preguntes = await preguntaService.getAll();
            return res.json(preguntes.map(PreguntaPublicDTO));
        } catch (error) {
            return enviarError(res, error);
        }
    }

    async getById(req, res) {
        try {
            const id = parseIdPositiu(req.params.id);
            const pregunta = await preguntaService.getById(id);
            return res.json(PreguntaPublicDTO(pregunta));
        } catch (error) {
            return enviarError(res, error);
        }
    }

    async create(req, res) {
        try {
            const validation = CrearPreguntaDTO.safeParse(req.body);
            if (!validation.success) {
                return res.status(400).json({ errors: validation.error.issues });
            }

            const pregunta = await preguntaService.create(validation.data);
            return res.status(201).json(PreguntaResponseDTO(pregunta));
        } catch (error) {
            return enviarError(res, error);
        }
    }

    async update(req, res) {
        try {
            const id = parseIdPositiu(req.params.id);
            const validation = ActualitzarPreguntaDTO.safeParse(req.body);
            if (!validation.success) {
                return res.status(400).json({ errors: validation.error.issues });
            }

            const pregunta = await preguntaService.update(id, validation.data);
            return res.json(PreguntaResponseDTO(pregunta));
        } catch (error) {
            return enviarError(res, error);
        }
    }

    async delete(req, res) {
        try {
            const id = parseIdPositiu(req.params.id);
            await preguntaService.delete(id);
            return res.json({ message: 'Pregunta eliminada correctament' });
        } catch (error) {
            return enviarError(res, error);
        }
    }

    async importar(req, res) {
        try {
            exigirFitxer(req, 'JSON');
            const informe = await preguntaService.importarJSON(req.file.path);
            return res.status(200).json(informe);
        } catch (error) {
            return enviarError(res, error);
        }
    }

    async importarJSONBody(req, res) {
        try {
            const informe = await preguntaService.importarJSONDades(req.body);
            return res.status(200).json(informe);
        } catch (error) {
            return enviarError(res, error);
        }
    }

    async importarCSV(req, res) {
        try {
            exigirFitxer(req, 'CSV');
            const informe = await preguntaService.importarCSV(req.file.path);
            return res.status(200).json(informe);
        } catch (error) {
            return enviarError(res, error);
        }
    }

    async exportarJSON(req, res) {
        try {
            return res.status(200).json(await preguntaService.exportarJSON());
        } catch (error) {
            return enviarError(res, error);
        }
    }

    async exportarCSV(req, res) {
        try {
            const { nomFitxer, contingut } = await preguntaService.exportarCSV();
            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.setHeader('Content-Disposition', `attachment; filename="${nomFitxer}"`);
            return res.status(200).send(contingut);
        } catch (error) {
            return enviarError(res, error);
        }
    }
}

module.exports = new PreguntaController();
