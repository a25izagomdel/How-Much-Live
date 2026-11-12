const RondaRepository = require('../repositories/ronda.repository.js');
const PartidaRepository = require('../repositories/partida.repository.js');
const RespostaService = require('./resposta.service.js');
const { obtenirConnexio, alliberarConnexio } = require('../utils/pool.js');
const AppError = require('../utils/app-error.js');

class RondaService {

    constructor() {
        this.repository = new RondaRepository();
        this.partidaRepository = new PartidaRepository();
        this.respostaService = new RespostaService();
    }

    async getAll(codi_partida = null) {
        if (codi_partida) {
            return this.repository.findByPartida(codi_partida);
        }

        return this.repository.findAll();
    }

    async getById(id) {
        const ronda = await this.repository.findById(id);

        if (!ronda) {
            throw new AppError(404, "Ronda no trobada");
        }

        return ronda;
    }

    async create(data) {
        const partida = await this.partidaRepository.findByCodiPartida(data.codi_partida);

        if (!partida) {
            throw new AppError(404, "Partida no trobada");
        }

        if (partida.estat === "acabada") {
            throw new AppError(409, "No es pot modificar una partida acabada");
        }

        return this.repository.create(data);
    }

    async actualitzarEstat(id_ronda, estat) {
        const conn = await obtenirConnexio();

        try {
            await conn.beginTransaction();

            const ronda = await this.repository.findById(id_ronda, conn);

            if (!ronda) {
                throw new AppError(404, "Ronda no trobada");
            }

            const partida = await this.partidaRepository.findByCodiPartida(
                ronda.codi_partida,
                conn
            );

            if (partida && partida.estat === "acabada") {
                throw new AppError(409, "No es pot modificar una partida acabada");
            }

            const actualitzada = await this.repository.actualitzarEstat(id_ronda, estat, conn);

            // En tancar una ronda es recalculen posicions i punts.
            if (estat === "tancada") {
                await this.respostaService.calcularPuntsRonda(id_ronda, conn);
            }

            await conn.commit();

            return actualitzada;

        } catch (error) {
            await conn.rollback();
            throw error;
        } finally {
            alliberarConnexio(conn);
        }
    }

    async calcular(id) {
        await this.getById(id);

        await this.respostaService.calcularPuntsRonda(id);

        return this.repository.findById(id);
    }

    async delete(id) {
        await this.getById(id);

        return this.repository.delete(id);
    }
}

module.exports = RondaService;
