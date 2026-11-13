const RespostaService = require("../services/resposta.service.js");
const {
    CrearRespostaDTO,
    ActualitzarRespostaDTO,
    RespostaResponseDTO
} = require("../dtos/resposta.dto.js");
const { enviarError } = require("../utils/http-error.js");
const { validarId } = require("../utils/validar-id.js");

const service = new RespostaService();

class RespostaController {

    static async getAll(req, res) {
        try {
            const filtres = {
                id_ronda: req.query.id_ronda 
                    ? Number(req.query.id_ronda) 
                    : null,
                id_participant: req.query.id_participant
                    ? Number(req.query.id_participant)
                    : null
            };

            const respostes = await service.getAll(filtres);

            res.json(respostes.map(RespostaResponseDTO));

        } catch (error) {
            enviarError(res, error);
        }
    }

    static async getById(req, res) {
        try {
            const resposta = await service.getById(
                validarId(req.params.id)
            );

            res.json(RespostaResponseDTO(resposta));

        } catch (error) {
            enviarError(res, error);
        }
    }

    static async create(req, res) {
        try {
            const validation = CrearRespostaDTO.safeParse(req.body);

            if (!validation.success) {
                return res.status(400).json({
                    errors: validation.error.issues
                });
            }

            const resposta = await service.create(validation.data);

            res.status(201).json(RespostaResponseDTO(resposta));

        } catch (error) {
            enviarError(res, error);
        }
    }

    static async update(req, res) {
        try {
            const validation = ActualitzarRespostaDTO.safeParse(req.body);

            if (!validation.success) {
                return res.status(400).json({
                    errors: validation.error.issues
                });
            }

            const resposta = await service.update(
                validarId(req.params.id),
                validation.data
            );

            res.json(RespostaResponseDTO(resposta));

        } catch (error) {
            enviarError(res, error);
        }
    }

    static async delete(req, res) {
        try {
            await service.delete(validarId(req.params.id));

            res.json({ message: "Resposta eliminada correctament" });

        } catch (error) {
            enviarError(res, error);
        }
    }
}

module.exports = RespostaController;
