const RondaService = require("../services/ronda.service.js");
const {
    CrearRondaDTO,
    ActualitzarEstatRondaDTO,
    RondaResponseDTO
} = require("../dtos/ronda.dto.js");
const { enviarError } = require("../utils/http-error.js");
const { validarId } = require("../utils/validar-id.js");

const service = new RondaService();

class RondaController {

    static async getAll(req, res) {
        try {
            const rondes = await service.getAll(
                req.query.codi_partida || null
            );

            res.json(rondes.map(RondaResponseDTO));

        } catch (error) {
            enviarError(res, error);
        }
    }

    static async getById(req, res) {
        try {
            const ronda = await service.getById(
                validarId(req.params.id)
            );

            res.json(RondaResponseDTO(ronda));

        } catch (error) {
            enviarError(res, error);
        }
    }

    static async create(req, res) {
        try {
            const validation = CrearRondaDTO.safeParse(req.body);

            if (!validation.success) {
                return res.status(400).json({
                    errors: validation.error.issues
                });
            }

            const ronda = await service.create(validation.data);

            res.status(201).json(RondaResponseDTO(ronda));

        } catch (error) {
            enviarError(res, error);
        }
    }

    static async actualitzarEstat(req, res) {
        try {
            const validation = ActualitzarEstatRondaDTO.safeParse(req.body);

            if (!validation.success) {
                return res.status(400).json({
                    errors: validation.error.issues
                });
            }

            const ronda = await service.actualitzarEstat(
                validarId(req.params.id),
                validation.data.estat
            );

            res.json(RondaResponseDTO(ronda));

        } catch (error) {
            enviarError(res, error);
        }
    }

    static async calcular(req, res) {
        try {
            const ronda = await service.calcular(
                validarId(req.params.id)
            );

            res.json(RondaResponseDTO(ronda));

        } catch (error) {
            enviarError(res, error);
        }
    }

    static async delete(req, res) {
        try {
            await service.delete(validarId(req.params.id));

            res.json({ message: "Ronda eliminada correctament" });

        } catch (error) {
            enviarError(res, error);
        }
    }
}

module.exports = RondaController;
