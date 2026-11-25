const { CrearSalaDTO, CodiSalaDTO, RespostaSalaDTO } = require("../dtos/sala.dto.js");
const { enviarError } = require("../utils/http-error.js");

// Fàbrica de controlador estàtic amb dependències injectades: cada servidor
// de proves té el seu propi servei i el seu propi Map, sense estat global.
function crearControladorSala({ servei, gestor }) {
    return class SalaController {
        static async create(req, res) {
            const validacio = CrearSalaDTO.safeParse(req.body);
            if (!validacio.success) {
                return res.status(400).json({ errors: validacio.error.issues });
            }

            try {
                const sala = await servei.crearSala(validacio.data);

                // El Map es muta només després del commit de la transacció.
                gestor.afegirSala({
                    codi_partida: sala.codi_partida,
                    estat: sala.estat,
                    configuracio: sala.configuracio,
                    hostId: sala.id_participant
                });

                // El token privat només es lliura aquí, en crear la sala.
                return res.status(201).json(sala);
            } catch (error) {
                return enviarError(res, error);
            }
        }

        static async getById(req, res) {
            const validacio = CodiSalaDTO.safeParse({ codi_partida: req.params.codi });
            if (!validacio.success) {
                return res.status(400).json({ errors: validacio.error.issues });
            }

            try {
                const sala = await servei.obtenirSala(validacio.data.codi_partida);
                // RespostaSalaDTO no té camp token: mai s'exposa en un GET.
                return res.status(200).json(RespostaSalaDTO(sala));
            } catch (error) {
                return enviarError(res, error);
            }
        }
    };
}

module.exports = { crearControladorSala };
