const PartidaService = require("../services/partida.service.js");

const {CrearPartidaDTO, PartidaResponseDTO } = require("../dtos/partida.dto.js");


const service = new PartidaService();

class PartidaController{

    static async getAll(req, res){
        try {
            const partidas = await service.getAll();

            res.json(partidas.map(PartidaResponseDTO));
            
        } catch (error) {
            res.status(500).json({error: error.message});
        }
    }

    static async getById(req, res) {
        try {
            const partida = await service.getById(
                Number(req.params.id)
            );

            res.json(PartidaResponseDTO(partida));

        } catch (error) {
            res.status(404).json({ error: error.message });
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

            res.status(201).json(PartidaResponseDTO(partida));

        } catch (error) {
            const status = error.code === "ER_DUP_ENTRY" ? 409 : 400;

            res.status(status).json({ error: error.message });
        }
    }

    static async updateStatus(req, res) {
        try {
            const { estat } = req.body;

            if (!["esperant", "en curs", "acabada"].includes(estat)) {
                return res.status(400).json({
                    error: "Estado no válido"
                });
            }

            const partida = await service.updateStatus(
                Number(req.params.id),
                estat
            );

            res.json(PartidaResponseDTO(partida));

        } catch (error) {
            res.status(400).json({ error: error.message });
        }
    }

    static async delete(req, res) {
        try {
            await service.delete(Number(req.params.id));

            res.json({ message: "Partida eliminada correctamente" });

        } catch (error) {
            res.status(400).json({ error: error.message });
        }
    }


}

module.exports = PartidaController;