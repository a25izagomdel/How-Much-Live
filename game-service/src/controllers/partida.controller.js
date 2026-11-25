const PartidaService = require("../services/partida.service.js");
const {
    CrearPartidaDTO,
    ActualitzarPartidaDTO,
    PartidaResponseDTO
} = require("../dtos/partida.dto.js");
const { RondaResponseDTO } = require("../dtos/ronda.dto.js");
const { enviarError } = require("../utils/http-error.js");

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
                Number(req.params.id)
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
                Number(req.params.id),
                estat
            );

            res.json(PartidaResponseDTO(partida));

        } catch (error) {
            enviarError(res, error);
        }
    }

    static async update(req, res) {
        try {
            const validation = ActualitzarPartidaDTO.safeParse(req.body);

            if (!validation.success) {
                return res.status(400).json({
                    errors: validation.error.issues
                });
            }

            const partida = await service.update(
                Number(req.params.id),
                validation.data
            );

            const resposta = PartidaResponseDTO(partida);

            if (partida.rondes) {
                resposta.rondes = partida.rondes.map(RondaResponseDTO);
            }

            res.json(resposta);

        } catch (error) {
            enviarError(res, error);
        }
    }

    static async delete(req, res) {
        try {
            await service.delete(Number(req.params.id));

            res.json({ message: "Partida eliminada correctament" });

        } catch (error) {
            enviarError(res, error);
        }
    }

    static async classificacio(req, res) {
        try {
            return res.status(200).json(await service.classificacio(Number(req.params.id)));
        } catch (error) {
            enviarError(res, error);
        }
    }

    static async exportarJSON(req, res) {
        try {
            const dades = await service.exportarJSON(Number(req.params.id));
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Content-Disposition', `attachment; filename="Partida_${dades.partida.codi_partida}.json"`);
            return res.status(200).json(dades);
        } catch (error) {
            enviarError(res, error);
        }
    }

    static async exportarCSV(req, res) {
        try {
            const { nomFitxer, contingut } = await service.exportarCSV(
                Number(req.params.id)
            );

            res.setHeader("Content-Type", "text/csv; charset=utf-8");
            res.setHeader("Content-Disposition", `attachment; filename="${nomFitxer}"`);
            return res.status(200).send(contingut);

        } catch (error) {
            enviarError(res, error);
        }
    }
}

module.exports = PartidaController;
