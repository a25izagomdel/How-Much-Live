const PartidaRepository = require('../repositories/partida.repository.js');
const RondaRepository = require('../repositories/ronda.repository.js');
const { obtenirConnexio, alliberarConnexio } = require('../utils/pool.js');
const AppError = require('../utils/app-error.js');

class PartidaService {

    constructor() {
        this.repository = new PartidaRepository();
        this.rondaRepository = new RondaRepository();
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

    // Crea la partida i les seves rondes en una única transacció.
    async create(data) {
        const conn = await obtenirConnexio();

        try {
            await conn.beginTransaction();

            const existing = await this.repository.findByCodigo(
                data.codi_partida,
                conn
            );

            if (existing) {
                throw new AppError(409, "El codi de partida ja existeix");
            }

            const partida = await this.repository.create(data, conn);

            const rondes = [];
            for (let i = 1; i <= data.num_rondas; i++) {
                const id_pregunta = await this.rondaRepository.findRandomPreguntaId(conn);

                if (!id_pregunta) {
                    throw new AppError(400, "No hi ha preguntes disponibles");
                }

                const ronda = await this.rondaRepository.create({
                    nombre_ronda: i,
                    estat: "en espera",
                    codi_partida: data.codi_partida,
                    id_pregunta
                }, conn);

                rondes.push(ronda);
            }

            await conn.commit();

            return { ...partida, rondes };

        } catch (error) {
            await conn.rollback();
            throw error;
        } finally {
            alliberarConnexio(conn);
        }
    }

    async updateStatus(id, estat) {
        const partida = await this.getById(id);

        if (partida.estat === "acabada") {
            throw new AppError(409, "No es pot modificar una partida acabada");
        }

        return this.repository.updateStatus(id, estat);
    }

    async delete(id) {
        await this.getById(id);

        return this.repository.delete(id);
    }
}

module.exports = PartidaService;
