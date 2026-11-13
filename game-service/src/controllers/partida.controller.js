const PartidaService = require("../services/partida.service.js");
const { CrearPartidaDTO, PartidaResponseDTO } = require("../dtos/partida.dto.js");
const { RondaResponseDTO } = require("../dtos/ronda.dto.js");
const { enviarError } = require("../utils/http-error.js");
const { validarId } = require("../utils/validar-id.js");

const service = new PartidaService();

class PartidaController {

    static async getAll(req, res) {
        try {
            const partidas = await service.getAll();

            res.json(partidas.map(PartidaResponseDTO));

        } catch (error) {
            enviarError(res, error);
        }
    }

    static async getById(req, res) {
        try {
            const partida = await service.getById(
                validarId(req.params.id)
            );

            res.json(PartidaResponseDTO(partida));

        } catch (error) {
            enviarError(res, error);
        }
    }

    static async create(req, res) {
        try {
            const validation = CrearPartidaDTO.safeParse(req.body);

            if (!validation.success) {
                return res.status(400).json({
                    errors: validation.error.issues
                });
            }

            const partida = await service.create(validation.data);

            const resposta = PartidaResponseDTO(partida);

            if (partida.rondes) {
                resposta.rondes = partida.rondes.map(RondaResponseDTO);
            }

            res.status(201).json(resposta);

        } catch (error) {
            enviarError(res, error);
        }
    }

    static async actualitzarEstat(req, res) {
        try {
            const { estat } = req.body;

            if (!["esperant", "en curs", "acabada"].includes(estat)) {
                return res.status(400).json({
                    error: "Estat no vàlid"
                });
            }

            const partida = await service.actualitzarEstat(
                validarId(req.params.id),
                estat
            );

            res.json(PartidaResponseDTO(partida));

        } catch (error) {
            enviarError(res, error);
        }
    }

    static async delete(req, res) {
        try {
            await service.delete(validarId(req.params.id));

            res.json({ message: "Partida eliminada correctament" });

        } catch (error) {
            enviarError(res, error);
        }
    }
}

module.exports = PartidaController;
