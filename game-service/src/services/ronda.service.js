const RondaRepository = require('../repositories/ronda.repository.js');
const PartidaRepository = require('../repositories/partida.repository.js');
const RespostaRepository = require('../repositories/resposta.repository.js');
const RespostaService = require('./resposta.service.js');
const { obtenirConnexio, alliberarConnexio } = require('../utils/pool.js');
const AppError = require('../utils/app-error.js');

class RondaService {

    constructor() {
        this.repository = new RondaRepository();
        this.partidaRepository = new PartidaRepository();
        this.respostaRepository = new RespostaRepository();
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

    // Tanca la ronda en una única transacció: bloqueja RONDA → PARTIDA →
    // RESPUESTA, valida la transició oberta → tancada, recalcula punts i
    // retorna les files de RESPUESTA ja actualitzades d'aquesta ronda.
    async tancar(id_ronda) {
        const conn = await obtenirConnexio();

        try {
            await conn.beginTransaction();

            const ronda = await this.repository.findByIdAmbBloqueig(id_ronda, conn);

            if (!ronda) {
                throw new AppError(404, "Ronda no trobada");
            }

            const rondaAmbPregunta = await this.repository.findAmbPregunta(id_ronda, conn);

            const partida = await this.partidaRepository.findByCodiPartidaAmbBloqueig(
                ronda.codi_partida,
                conn
            );

            if (!partida) {
                throw new AppError(404, "Partida no trobada");
            }

            if (partida.estat === "acabada") {
                throw new AppError(409, "No es pot modificar una partida acabada");
            }

            if (ronda.estat === "tancada") {
                throw new AppError(409, "La ronda ja està tancada");
            }

            if (ronda.estat !== "oberta") {
                throw new AppError(409, "La ronda no està oberta");
            }

            await this.repository.actualitzarEstat(id_ronda, "tancada", conn);
            await this.respostaService.calcularPuntsRonda(
                id_ronda,
                conn,
                rondaAmbPregunta
            );

            const respostes = await this.respostaRepository.findByRonda(id_ronda, conn);

            await conn.commit();

            return respostes;

        } catch (error) {
            await conn.rollback();
            throw error;
        } finally {
            alliberarConnexio(conn);
        }
    }

    async actualitzarEstat(id_ronda, estat) {
        // El tancament té la seva pròpia transacció amb validació de transició.
        if (estat === "tancada") {
            await this.tancar(id_ronda);
            return this.getById(id_ronda);
        }

        if (!["en espera", "oberta", "tancada"].includes(estat)) {
            throw new AppError(400, "Estat de ronda no vàlid");
        }

        const conn = await obtenirConnexio();

        try {
            await conn.beginTransaction();

            const ronda = await this.repository.findByIdAmbBloqueig(id_ronda, conn);

            if (!ronda) {
                throw new AppError(404, "Ronda no trobada");
            }

            const partida = await this.partidaRepository.findByCodiPartidaAmbBloqueig(
                ronda.codi_partida,
                conn
            );

            if (!partida) {
                throw new AppError(404, "Partida no trobada");
            }

            if (partida.estat === "acabada") {
                throw new AppError(409, "No es pot modificar una partida acabada");
            }

            // Un cop tancada, la ronda no es reobre: els punts ja estan
            // calculats i una transició enrere desordenaria la classificació.
            if (ronda.estat === "tancada") {
                throw new AppError(409, "No es pot reobrir una ronda tancada");
            }

            const actualitzada = await this.repository.actualitzarEstat(id_ronda, estat, conn);

            await conn.commit();

            return actualitzada;

        } catch (error) {
            await conn.rollback();
            throw error;
        } finally {
            alliberarConnexio(conn);
        }
    }

    // POST /api/rondes/:id/calcular fa servir el mateix camí que el tancament
    // del WebSocket: bloqueig RONDA → PARTIDA → RESPUESTA, validació de la
    // transició i recàlcul de punts dins de la transacció. No es calcula mai
    // fora d'una transacció perquè podria xocar amb una resposta tardana.
    async calcular(id) {
        await this.tancar(id);

        return this.getById(id);
    }

    async delete(id) {
        await this.getById(id);

        return this.repository.delete(id);
    }
}

module.exports = RondaService;
