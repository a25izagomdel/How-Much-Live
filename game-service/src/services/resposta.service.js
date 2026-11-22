const RespostaRepository = require('../repositories/resposta.repository.js');
const RondaRepository = require('../repositories/ronda.repository.js');
const PartidaRepository = require('../repositories/partida.repository.js');
const { obtenirConnexio, alliberarConnexio } = require('../utils/pool.js');
const { calcularPunts } = require('../utils/puntuacio.js');
const AppError = require('../utils/app-error.js');

class RespostaService {

    constructor() {
        this.repository = new RespostaRepository();
        this.rondaRepository = new RondaRepository();
        this.partidaRepository = new PartidaRepository();
    }

    async getAll(filtres = {}) {
        if (filtres.id_ronda) {
            return this.repository.findByRonda(filtres.id_ronda);
        }

        if (filtres.id_participant) {
            return this.repository.findByParticipant(filtres.id_participant);
        }

        return this.repository.findAll();
    }

    async getById(id) {
        const resposta = await this.repository.findById(id);

        if (!resposta) {
            throw new AppError(404, "Resposta no trobada");
        }

        return resposta;
    }

    // Comprova que la ronda estigui oberta i la partida no estigui acabada.
    async validarRondaJugable(ronda, conn = null) {
        if (ronda.estat !== "oberta") {
            throw new AppError(409, "La ronda no està oberta");
        }

        const partida = await this.partidaRepository.findByCodiPartidaAmbBloqueig(
            ronda.codi_partida,
            conn
        );

        if (!partida) {
            throw new AppError(404, "Partida no trobada");
        }

        if (partida.estat === "acabada") {
            throw new AppError(409, "La partida està acabada");
        }
    }

    // Recalcula posició i punts de totes les respostes d'una ronda.
    // Si ja tenim la ronda amb la pregunta llegida abans de bloquejar la
    // PARTIDA, la reutilitzem per no tornar a accedir a RONDA després.
    async calcularPuntsRonda(id_ronda, conn = null, rondaAmbPregunta = null) {
        const ronda = rondaAmbPregunta ?? await this.rondaRepository.findAmbPregunta(id_ronda, conn);

        if (!ronda) {
            throw new AppError(404, "Ronda no trobada");
        }

        const respostes = await this.repository.findByRonda(id_ronda, conn);
        const calcul = calcularPunts(respostes, ronda.resposta_correcta);

        for (const resposta of calcul) {
            await this.repository.updatePosicioPunts(
                resposta.id_resposta,
                resposta.posicio,
                resposta.punts,
                conn
            );
        }

        return calcul;
    }

    async create(data) {
        const conn = await obtenirConnexio();

        try {
            await conn.beginTransaction();

            // Ordre de bloquejos: RONDA → PARTIDA → RESPUESTA.
            const ronda = await this.rondaRepository.findByIdAmbBloqueig(data.id_ronda, conn);

            if (!ronda) {
                throw new AppError(404, "Ronda no trobada");
            }

            const rondaAmbPregunta = await this.rondaRepository.findAmbPregunta(
                data.id_ronda,
                conn
            );

            await this.validarRondaJugable(ronda, conn);

            const existing = await this.repository.findByParticipantIRonda(
                data.id_participant,
                data.id_ronda,
                conn
            );

            if (existing) {
                throw new AppError(409, "Ja existeix una resposta per a aquest participant en aquesta ronda");
            }

            const creada = await this.repository.create({
                id_participant: data.id_participant,
                id_ronda: data.id_ronda,
                valor_estimat: data.valor_estimat,
                posicio: 0,
                punts: 0
            }, conn);

            await this.calcularPuntsRonda(data.id_ronda, conn, rondaAmbPregunta);

            await conn.commit();

            return this.repository.findById(creada.id_resposta, conn);

        } catch (error) {
            await conn.rollback();
            throw error;
        } finally {
            alliberarConnexio(conn);
        }
    }

    async update(id, data) {
        const conn = await obtenirConnexio();

        try {
            await conn.beginTransaction();

            const resposta = await this.repository.findById(id, conn);

            if (!resposta) {
                throw new AppError(404, "Resposta no trobada");
            }

            // Ordre de bloquejos: RONDA → PARTIDA → RESPUESTA.
            const ronda = await this.rondaRepository.findByIdAmbBloqueig(resposta.id_ronda, conn);

            if (!ronda) {
                throw new AppError(404, "Ronda no trobada");
            }

            const rondaAmbPregunta = await this.rondaRepository.findAmbPregunta(
                resposta.id_ronda,
                conn
            );

            await this.validarRondaJugable(ronda, conn);

            await this.repository.actualitzarValorEstimat(id, data.valor_estimat, conn);
            await this.calcularPuntsRonda(resposta.id_ronda, conn, rondaAmbPregunta);

            await conn.commit();

            return this.repository.findById(id, conn);

        } catch (error) {
            await conn.rollback();
            throw error;
        } finally {
            alliberarConnexio(conn);
        }
    }

    async delete(id) {
        const conn = await obtenirConnexio();

        try {
            await conn.beginTransaction();

            const resposta = await this.repository.findById(id, conn);

            if (!resposta) {
                throw new AppError(404, "Resposta no trobada");
            }

            // Ordre de bloquejos: RONDA → PARTIDA → RESPUESTA.
            const ronda = await this.rondaRepository.findByIdAmbBloqueig(resposta.id_ronda, conn);

            if (!ronda) {
                throw new AppError(404, "Ronda no trobada");
            }

            const rondaAmbPregunta = await this.rondaRepository.findAmbPregunta(
                resposta.id_ronda,
                conn
            );

            await this.validarRondaJugable(ronda, conn);

            await this.repository.delete(id, conn);
            await this.calcularPuntsRonda(resposta.id_ronda, conn, rondaAmbPregunta);

            await conn.commit();

            return true;

        } catch (error) {
            await conn.rollback();
            throw error;
        } finally {
            alliberarConnexio(conn);
        }
    }
}

module.exports = RespostaService;
