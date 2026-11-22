const { stringify } = require('csv-stringify/sync');

const PartidaRepository = require('../repositories/partida.repository.js');
const RondaRepository = require('../repositories/ronda.repository.js');
const ParticipantRepository = require('../repositories/participant.repository.js');
const { obtenirConnexio, alliberarConnexio } = require('../utils/pool.js');
const AppError = require('../utils/app-error.js');

// Baralla una còpia de l'array amb Fisher–Yates.
function barallar(items) {
    const baralla = [...items];

    for (let i = baralla.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [baralla[i], baralla[j]] = [baralla[j], baralla[i]];
    }

    return baralla;
}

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

            // Cada ronda rep una pregunta diferent: es barallen els ids
            // candidats i se'n prenen tants com rondes hi hagi.
            const disponibles = await this.rondaRepository.findPreguntaIds(
                data.id_categoria,
                conn
            );

            if (disponibles.length < data.num_rondas) {
                const preguntes = disponibles.length === 1 ? "pregunta" : "preguntes";
                const rondes = data.num_rondas === 1 ? "ronda" : "rondes";

                throw new AppError(
                    400,
                    `Aquesta categoria només té ${disponibles.length} ${preguntes} i has demanat ${data.num_rondas} ${rondes}. Tria menys rondes o una altra categoria.`
                );
            }

            const baralla = barallar(disponibles);
            const rondes = [];

            for (let i = 1; i <= data.num_rondas; i++) {
                const ronda = await this.rondaRepository.create({
                    nombre_ronda: i,
                    estat: "en espera",
                    codi_partida: data.codi_partida,
                    id_pregunta: baralla[i - 1]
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

    async exportarCSV(id_partida) {
        // 1. Reutilizamos tu propio método getById (lanza 404 si no existe)
        const partida = await this.getById(id_partida);

        // 2. Comprobamos que la partida esté acabada
        if (partida.estat !== 'acabada') {
            throw new AppError(400, 'Només es poden exportar partides acabades.');
        }

        // 3. Pedimos los datos al repositorio usando partida.codi_partida
        const classificacio = await this.repository.obtenirClassificacioFinal(partida.codi_partida);
        const detallRespostes = await this.repository.obtenirDetallRespostes(partida.codi_partida);

        const classificacioAmbPosicio = classificacio.map((fila, index) => ({
            posicio: `${index + 1}º`,
            participant: fila.participant,
            punts_totals: fila.punts_totals
        }));

        // 4. Convertimos ambos resultados a CSV con csv-stringify
        const csvClassificacio = stringify(classificacioAmbPosicio, {
            header: true,
            delimiter: ';',
            columns: {
                posicio: 'Posició',
                participant: 'Nom del Participant',
                punts_totals: 'Punts Totals'
            }
        });

        const csvDetall = stringify(detallRespostes, {
            header: true,
            delimiter: ';',
            columns: {
                ronda: 'Ronda',
                pregunta: 'Pregunta',
                resposta_correcta: 'Resposta Correcta',
                participant: 'Nom del Participant',
                resposta_donada: 'Resposta del Participant',
                posicio: 'Posició',
                punts_ronda: 'Punts obtinguts per Ronda'
            }
        });

        const contingut = [
            '\uFEFFRESUM DE PARTIDA;How Much?! LIVE',
            `Codi de Partida;${partida.codi_partida}`,
            `Estat;${partida.estat.toUpperCase()}`,
            '',
            'CLASSIFICACIÓ FINAL',
            csvClassificacio.trim(),
            '',
            'DETALL PER RONDA',
            csvDetall.trim()
        ].join('\n');

        return {
            nomFitxer: `Partida_${partida.codi_partida}.csv`,
            contingut
        };
    }
}

module.exports = PartidaService;
