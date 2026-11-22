const preguntaService = require('../services/pregunta.service.js');
const { 
    CrearPreguntaDTO,
    ActualitzarPreguntaDTO,
    PreguntaResponseDTO
} = require("../dtos/pregunta.dto.js");
const { enviarError } = require("../utils/http-error.js");

class PreguntaController {
    
    async getAll(req, res) {
      try {
        const preguntes = await preguntaService.getAll();
        return res.json(preguntes.map(PreguntaResponseDTO));
      } catch (error) {
        return enviarError(res, error);
      }
    }

    async getById(req, res) {
        try {
            const { id } = req.params;
            const pregunta = await preguntaService.getById(id);
            return res.json(PreguntaResponseDTO(pregunta));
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
            const { id } = req.params;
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
            const { id } = req.params;
            await preguntaService.delete(id);
            return res.json({ message: "Pregunta eliminada correctament" });
        } catch (error) {
            return enviarError(res, error);
        }
    }

    async importar(req, res) {
        try {
            if (!req.file) {
                return res.status(400).json({ error: "Cal adjuntar un fitxer JSON amb el camp 'fitxer'" });
            }

            const informe = await preguntaService.importarJSON(req.file.path);
            return res.status(200).json(informe);
        } catch (error) {
            return enviarError(res, error);
        }
    }
}

module.exports = new PreguntaController();