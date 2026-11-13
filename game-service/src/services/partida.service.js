const PartidaRepository = require('../repositories/partida.repository.js');
const RondaRepository = require('../repositories/ronda.repository.js');
const ParticipantRepository = require('../repositories/participant.repository.js');
const { obtenirConnexio, alliberarConnexio } = require('../utils/pool.js');
const AppError = require('../utils/app-error.js');

class PartidaService {

    constructor() {
        this.repository = new PartidaRepository();
        this.rondaRepository = new RondaRepository();
        this.participantRepository = new ParticipantRepository();
    }

    async getAll() {
        return this.repository.findAll();
    }

    async getById(id) {
        const partida = await this.repository.findById(id);

        if (!partida) {
            throw new AppError(404, "Partida no trobada");
        }

        return partida;
    }

    // Crea la partida, les seves rondes i el participant del host
    // en una única transacció.
    async create(data, nom = null) {
        const conn = await obtenirConnexio();

        try {
            await conn.beginTransaction();

            const existing = await this.repository.findByCodiPartida(
                data.codi_partida,
                conn
            );

            if (existing) {
                throw new AppError(409, "El codi de partida ja existeix");
            }

            const partida = await this.repository.create(data, conn);

            const preguntaIds = await this.rondaRepository.findPreguntaIds(
                data.id_categoria,
                conn
            );

            if (preguntaIds.length < data.num_rondas) {
                throw new AppError(
                    400,
                    `Només hi ha ${preguntaIds.length} preguntes disponibles per aquesta categoria i se n'han demanat ${data.num_rondas}`
                );
            }

            // Barreja (Fisher-Yates) i agafa una pregunta diferent per ronda.
            for (let i = preguntaIds.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [preguntaIds[i], preguntaIds[j]] = [preguntaIds[j], preguntaIds[i]];
            }

            const seleccionades = preguntaIds.slice(0, data.num_rondas);

            const rondes = [];
            for (let i = 0; i < seleccionades.length; i++) {
                const ronda = await this.rondaRepository.create({
                    nombre_ronda: i + 1,
                    estat: "en espera",
                    codi_partida: data.codi_partida,
                    id_pregunta: seleccionades[i]
                }, conn);

                rondes.push(ronda);
            }

            // El host ocupa la primera plaça de la partida.
            const host = nom
                ? await this.participantRepository.create({
                    nom,
                    codi_partida: data.codi_partida
                }, conn)
                : null;

            await conn.commit();

            return { ...partida, rondes, host };

        } catch (error) {
            await conn.rollback();
            throw error;
        } finally {
            alliberarConnexio(conn);
        }
    }

    async actualitzarEstat(id_partida, estat) {
        const partida = await this.getById(id_partida);

        if (partida.estat === "acabada") {
            throw new AppError(409, "No es pot modificar una partida acabada");
        }

        return this.repository.actualitzarEstat(id_partida, estat);
    }

    async delete(id) {
        await this.getById(id);

        return this.repository.delete(id);
    }
}

module.exports = PartidaService;
