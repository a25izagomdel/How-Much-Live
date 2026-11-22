const ParticipantRepository = require('../repositories/participant.repository.js');
const PartidaRepository = require('../repositories/partida.repository.js');
const { obtenirConnexio, alliberarConnexio } = require('../utils/pool.js');
const AppError = require('../utils/app-error.js');

class ParticipantService {

    constructor() {
        this.repository = new ParticipantRepository();
        this.partidaRepository = new PartidaRepository();
    }

    async getAll(codi_partida = null) {
        if (codi_partida) {
            return this.repository.findByPartida(codi_partida);
        }

        return this.repository.findAll();
    }

    async getById(id) {
        const participant = await this.repository.findById(id);

        if (!participant) {
            throw new AppError(404, "Participant no trobat");
        }

        return participant;
    }

    async getByNom(codi_partida, nom) {
        return this.repository.findByPartidaINom(codi_partida, nom)   
    }

    async create(data) {
        const conn = await obtenirConnexio();

        try {
            await conn.beginTransaction();

            // Bloqueja la partida perquè la comprovació del límit sigui atòmica
            // (dues peticions simultànies no poden superar el màxim).
            const partida = await this.partidaRepository.findByCodiPartidaAmbBloqueig(
                data.codi_partida,
                conn
            );

            if (!partida) {
                throw new AppError(404, "Partida no trobada");
            }

            // Només es pot donar d'alta un participant abans de començar.
            if (partida.estat !== "esperant") {
                throw new AppError(409, "La partida ja ha començat");
            }

            const total = await this.repository.countByPartida(
                data.codi_partida,
                conn
            );

            if (total >= partida.num_participants) {
                throw new AppError(409, "La partida ja té el màxim de participants");
            }

            const existing = await this.repository.findByPartidaINom(
                data.codi_partida,
                data.nom,
                conn
            );

            if (existing) {
                throw new AppError(409, "El participant ja existeix en aquesta partida");
            }

            const participant = await this.repository.create(data, conn);

            await conn.commit();

            return participant;

        } catch (error) {
            await conn.rollback();
            throw error;
        } finally {
            alliberarConnexio(conn);
        }
    }

    // Les modificacions i baixes requereixen el token privat del participant.
    // Sense capçalera → 403; token incorrecte → 404 (així no es revela si el
    // participant existeix).
    async verificarToken(id, token) {
        if (!token) {
            throw new AppError(403, "Cal el token de reconnexió");
        }

        const participant = await this.repository.findById(id);

        if (!participant || participant.rejoin_token !== token) {
            throw new AppError(404, "Participant no trobat");
        }

        return participant;
    }

    async update(id, nom, token = null) {
        await this.verificarToken(id, token);

        const participant = await this.getById(id);

        const existing = await this.repository.findByPartidaINom(
            participant.codi_partida,
            nom
        );

        if (existing && existing.id_participant !== participant.id_participant) {
            throw new AppError(409, "El participant ja existeix en aquesta partida");
        }

        return this.repository.update(id, nom);
    }

    async delete(id, token = null) {
        await this.verificarToken(id, token);
        await this.getById(id);

        return this.repository.delete(id);
    }
}

module.exports = ParticipantService;
