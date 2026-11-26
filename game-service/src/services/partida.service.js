const { stringify } = require('csv-stringify/sync');

const PartidaRepository = require('../repositories/partida.repository.js');
const RondaRepository = require('../repositories/ronda.repository.js');
const ParticipantRepository = require('../repositories/participant.repository.js');
const { obtenirConnexio, alliberarConnexio } = require('../utils/pool.js');
const { generarCodiPartida, MAX_INTENTS_CODI } = require('../utils/codi.js');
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

function esDupEntry(error) {
    const codi = error?.code || error?.parent?.code || error?.original?.code;
    return codi === 'ER_DUP_ENTRY';
}

class PartidaService {

    // Injecció opcional per a les proves: el comportament per defecte és el
    // mateix de sempre (repositoris reals, pool únic i generador de 4 caràcters).
    constructor({
        repository,
        rondaRepository,
        participantRepository,
        obtenirConnexio: obtenirConnexioInjectada,
        alliberarConnexio: alliberarConnexioInjectada,
        generarCodi
    } = {}) {
        this.repository = repository || new PartidaRepository();
        this.rondaRepository = rondaRepository || new RondaRepository();
        this.participantRepository = participantRepository || new ParticipantRepository();
        this.obtenirConnexio = obtenirConnexioInjectada || obtenirConnexio;
        this.alliberarConnexio = alliberarConnexioInjectada || alliberarConnexio;
        this.generarCodi = generarCodi || generarCodiPartida;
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

    // Crea la partida, les seves rondes i el participant del host en una
    // única transacció. `reservarCodi` és exclusiu del flux de sales: la
    // ruta genèrica d'administració passa un codi explícit i no el regenera.
    async create(data, nom = null, opcions = {}) {
        if (opcions.reservarCodi) {
            return this._crearAmbCodiReservat(
                data,
                nom,
                opcions.generarCodi || this.generarCodi
            );
        }
        return this._crearAmbCodiExplicit(data, nom);
    }

    // Codi triat per l'administrador: es respecta exactament, sense lock ni
    // reintents (l'únic recurs és la restricció UNIQUE de PARTIDA).
    async _crearAmbCodiExplicit(data, nom) {
        const conn = await this.obtenirConnexio();

        try {
            await conn.beginTransaction();

            const existing = await this.repository.findByCodiPartida(
                data.codi_partida,
                conn
            );

            if (existing) {
                throw new AppError(409, "El codi de partida ja existeix");
            }

            const resultat = await this.inserirPartida(conn, data, nom);
            await conn.commit();
            return resultat;
        } catch (error) {
            try {
                await conn.rollback();
            } catch {
                // Si la connexió ja és invalidada, conservam l'error original.
            }
            throw error;
        } finally {
            this.alliberarConnexio(conn);
        }
    }

    // Codi de sala: GET_LOCK compartit amb l'altre servei, comprovació de les
    // dues taules i lock retingut fins al commit (o rollback). Cada candidat
    // que xoca allibera el seu lock abans de provar el següent.
    async _crearAmbCodiReservat(data, nom, generarCodi) {
        for (let intent = 0; intent < MAX_INTENTS_CODI; intent++) {
            const conn = await this.obtenirConnexio();
            let codiReservat = null;

            try {
                await conn.beginTransaction();

                const codi = generarCodi();
                if (!(await this.repository.reservarCodi(codi, conn))) {
                    await conn.rollback();
                    continue;
                }
                codiReservat = codi;

                const propi = await this.repository.findByCodiPartida(codi, conn);
                const altre = await this.repository.codiEnUsAltreServei(codi, conn);

                if (propi || altre) {
                    await this.alliberarCodi(conn, codi);
                    codiReservat = null;
                    await conn.rollback();
                    continue;
                }

                const resultat = await this.inserirPartida(
                    conn,
                    { ...data, codi_partida: codi },
                    nom
                );
                await conn.commit();
                return resultat;
            } catch (error) {
                try {
                    await conn.rollback();
                } catch {
                    // No es tapai l'error que ha provocat el rollback.
                }
                if (esDupEntry(error) && intent < MAX_INTENTS_CODI - 1) {
                    // La UNIQUE és l'últim recurs: proven un altre codi.
                    continue;
                }
                throw error;
            } finally {
                if (codiReservat) await this.alliberarCodi(conn, codiReservat);
                this.alliberarConnexio(conn);
            }
        }

        throw new AppError(503, "No s'ha pogut generar un codi de sala únic");
    }

    // Un error en alliberar el lock mai ha de substituir l'error real de la
    // transacció (commit, insert, rollback, ...).
    async alliberarCodi(conn, codi) {
        try {
            await this.repository.alliberarCodi(codi, conn);
        } catch {
            // S'ignora a propòsit: la connexió es retorna igualment al pool.
        }
    }

    // Feina comuna a les dues vies de creació, dins de la transacció oberta.
    async inserirPartida(conn, dades, nom) {
        const partida = await this.repository.create(dades, conn);

        // Cada ronda rep una pregunta diferent: es barallen els ids
        // candidats i se'n prenen tants com rondes hi hagi.
        const disponibles = await this.rondaRepository.findPreguntaIds(
            dades.id_categoria,
            conn
        );

        if (disponibles.length < dades.num_rondas) {
            const preguntes = disponibles.length === 1 ? "pregunta" : "preguntes";
            const rondes = dades.num_rondas === 1 ? "ronda" : "rondes";

            throw new AppError(
                400,
                `Aquesta categoria només té ${disponibles.length} ${preguntes} i has demanat ${dades.num_rondas} ${rondes}. Tria menys rondes o una altra categoria.`
            );
        }

        const baralla = barallar(disponibles);
        const rondes = [];

        for (let i = 1; i <= dades.num_rondas; i++) {
            const ronda = await this.rondaRepository.create({
                nombre_ronda: i,
                estat: "en espera",
                codi_partida: dades.codi_partida,
                id_pregunta: baralla[i - 1]
            }, conn);

            rondes.push(ronda);
        }

        // El host ocupa la primera plaça de la partida.
        const host = nom
            ? await this.participantRepository.create({
                nom,
                codi_partida: dades.codi_partida
            }, conn)
            : null;

        return { ...partida, codi_partida: dades.codi_partida, rondes, host };
    }

    async actualitzarEstat(id_partida, estat) {
        const partida = await this.getById(id_partida);

        if (partida.estat === "acabada") {
            throw new AppError(409, "No es pot modificar una partida acabada");
        }

        return this.repository.actualitzarEstat(id_partida, estat);
    }

    // Actualitza la configuració de la partida i regenera les rondes pendents
    // en una única transacció mentre la partida encara està en espera.
    async update(id_partida, data) {
        const conn = await obtenirConnexio();

        try {
            await conn.beginTransaction();

            const trobada = await this.repository.findById(id_partida, conn);
            if (!trobada) {
                throw new AppError(404, "Partida no trobada");
            }

            const partida = await this.repository.findByCodiPartidaAmbBloqueig(
                trobada.codi_partida,
                conn
            );

            if (!partida) {
                throw new AppError(404, "Partida no trobada");
            }

            if (partida.estat !== "esperant") {
                throw new AppError(
                    409,
                    "Només es pot editar una partida mentre està en espera"
                );
            }

            const participantsActuals = await this.participantRepository.countByPartida(
                partida.codi_partida,
                conn
            );

            if (data.num_participants < participantsActuals) {
                throw new AppError(
                    400,
                    `El màxim de participants (${data.num_participants}) no pot ser menor que els jugadors actuals (${participantsActuals}).`
                );
            }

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

            const disponiblesSet = new Set(disponibles);
            let seleccionades = [];

            if (Array.isArray(data.preguntes_ids) && data.preguntes_ids.length > 0) {
                const uniques = [...new Set(data.preguntes_ids.map(Number))];
                const invalides = uniques.filter((id) => !disponiblesSet.has(id));
                if (invalides.length > 0) {
                    throw new AppError(
                        400,
                        "Algunes preguntes seleccionades no pertanyen a la categoria triada."
                    );
                }
                seleccionades = uniques.slice(0, data.num_rondas);
            }

            if (seleccionades.length < data.num_rondas) {
                const usades = new Set(seleccionades);
                const restants = barallar(disponibles.filter((id) => !usades.has(id)));
                seleccionades.push(...restants.slice(0, data.num_rondas - seleccionades.length));
            }

            const actualitzada = await this.repository.update(id_partida, data, conn);

            await this.rondaRepository.deleteByPartida(partida.codi_partida, conn);

            const rondes = [];
            for (let i = 1; i <= data.num_rondas; i++) {
                const ronda = await this.rondaRepository.create({
                    nombre_ronda: i,
                    estat: "en espera",
                    codi_partida: partida.codi_partida,
                    id_pregunta: seleccionades[i - 1]
                }, conn);

                rondes.push(ronda);
            }

            await conn.commit();

            return { ...actualitzada, rondes };
        } catch (error) {
            await conn.rollback();
            throw error;
        } finally {
            alliberarConnexio(conn);
        }
    }

    async delete(id) {
        await this.getById(id);

        return this.repository.delete(id);
    }

    // Classificació acumulada amb SQL (JOIN + SUM + GROUP BY), sense estat en memòria.
    async classificacio(id_partida) {
        const partida = await this.getById(id_partida);
        return {
            codi_partida: partida.codi_partida,
            classificacio: await this.repository.obtenirClassificacioFinal(partida.codi_partida)
        };
    }

    // Dades d'exportació en una única lectura, només per a partides acabades.
    async _dadesExportacio(id_partida) {
        const partida = await this.getById(id_partida);
        if (partida.estat !== 'acabada') {
            throw new AppError(400, 'Només es poden exportar partides acabades.');
        }

        const respostes = await this.repository.obtenirDadesExportacio(partida.codi_partida);
        const classificacio = await this.repository.obtenirClassificacioFinal(partida.codi_partida);

        return { partida, respostes, classificacio };
    }

    // CSV pla documentat a docs/04-acces-a-dades.md: una fila per resposta.
    async exportarCSV(id_partida) {
        const { partida, respostes } = await this._dadesExportacio(id_partida);

        const files = respostes.map((fila) => ({
            codi_partida: fila.codi_partida,
            nom_participant: fila.nom_participant,
            ronda: fila.ronda,
            pregunta: fila.pregunta,
            resposta_correcta: fila.resposta_correcta,
            valor_estimat: fila.valor_estimat,
            distancia: fila.distancia,
            posicio: fila.posicio,
            punts: fila.punts,
            total: fila.total
        }));

        const contingut = stringify(files, {
            header: true,
            delimiter: ',',
            columns: [
                'codi_partida', 'nom_participant', 'ronda', 'pregunta',
                'resposta_correcta', 'valor_estimat', 'distancia',
                'posicio', 'punts', 'total'
            ]
        });

        return {
            nomFitxer: `Partida_${partida.codi_partida}.csv`,
            contingut
        };
    }

    async exportarJSON(id_partida) {
        const { partida, respostes, classificacio } = await this._dadesExportacio(id_partida);

        return {
            partida: {
                id_partida: partida.id_partida,
                codi_partida: partida.codi_partida,
                estat: partida.estat,
                data_inici: partida.data_inici,
                id_categoria: partida.id_categoria,
                num_rondas: partida.num_rondas,
                num_participants: partida.num_participants
            },
            classificacio: classificacio.map((fila) => ({
                participant: fila.participant,
                punts_totals: fila.punts_totals
            })),
            respostes: respostes.map((fila) => ({
                ronda: fila.ronda,
                nom_participant: fila.nom_participant,
                pregunta: fila.pregunta,
                resposta_correcta: fila.resposta_correcta,
                valor_estimat: fila.valor_estimat,
                distancia: fila.distancia,
                posicio: fila.posicio,
                punts: fila.punts,
                total: fila.total
            }))
        };
    }
}

module.exports = PartidaService;
