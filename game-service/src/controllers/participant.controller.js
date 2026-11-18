const ParticipantService = require("../services/participant.service.js");
const {
    CrearParticipantDTO,
    ActualitzarParticipantDTO,
    ParticipantResponseDTO
} = require("../dtos/participant.dto.js");
const { enviarError } = require("../utils/http-error.js");

const service = new ParticipantService();

class ParticipantController {

    static async getAll(req, res) {
        try {
            const participants = await service.getAll(
                req.query.codi_partida || null
            );

            res.json(participants.map(ParticipantResponseDTO));

        } catch (error) {
            enviarError(res, error);
        }
    }

    static async getById(req, res) {
        try {
            const participant = await service.getById(
                Number(req.params.id)
            );

            res.json(ParticipantResponseDTO(participant));

        } catch (error) {
            enviarError(res, error);
        }
    }

    static async create(req, res) {
        try {
            const validation = CrearParticipantDTO.safeParse(req.body);

            if (!validation.success) {
                return res.status(400).json({
                    errors: validation.error.issues
                });
            }

            const participant = await service.create(validation.data);

            // El token privat no s'exposa en cap resposta REST: el rep el
            // propi participant pel canal WS (joined) o en crear la sala.
            res.status(201).json(ParticipantResponseDTO(participant));

        } catch (error) {
            enviarError(res, error);
        }
    }

    static async update(req, res) {
        try {
            const validation = ActualitzarParticipantDTO.safeParse(req.body);

            if (!validation.success) {
                return res.status(400).json({
                    errors: validation.error.issues
                });
            }

            const participant = await service.update(
                Number(req.params.id),
                validation.data.nom,
                req.get("x-rejoin-token") || ""
            );

            res.json(ParticipantResponseDTO(participant));

        } catch (error) {
            enviarError(res, error);
        }
    }

    static async delete(req, res) {
        try {
            await service.delete(
                Number(req.params.id),
                req.get("x-rejoin-token") || ""
            );

            res.json({ message: "Participant eliminat correctament" });

        } catch (error) {
            enviarError(res, error);
        }
    }
}

module.exports = ParticipantController;
