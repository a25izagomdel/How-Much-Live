const fs = require('fs/promises');
const { parse } = require('csv-parse/sync');
const { stringify } = require('csv-stringify/sync');
const sequelize = require('../config/sequelize.js');
const categoryRepository = require('../repositories/category.repository.js');
const preguntaRepository = require('../repositories/pregunta.repository.js');
const {
    validarPregunta,
    normalitzarPregunta,
    PreguntaResponseDTO,
    CrearCategoriaImportDTO
} = require('../dtos/pregunta.dto.js');
const AppError = require('../utils/app-error.js');

// Accepta les capçaleres documentades i els àlies habituals per no perdre informació.
const CAPCALERES_CSV = {
    enunciat: 'enunciat',
    pregunta: 'enunciat',
    question: 'enunciat',
    resposta_correcta: 'resposta_correcta',
    resposta: 'resposta_correcta',
    answer: 'resposta_correcta',
    unitat: 'unitat',
    unit: 'unitat',
    minimo: 'minimo',
    min: 'minimo',
    maximo: 'maximo',
    max: 'maximo',
    id_categoria: 'id_categoria',
    categoria: 'id_categoria',
    category: 'id_categoria',
    imagen_url: 'imagen_url',
    image_url: 'imagen_url',
    imagen_keyword: 'imagen_keyword',
    image_keyword: 'imagen_keyword',
    imagen_alt: 'imagen_alt',
    image_alt: 'imagen_alt'
};

// Els números BIGINT es deixen com a cadena per no perdre precisió; el DTO
// i el model validen el rang amb BigInt abans de desar-los.
function buitANull(valor) {
    if (valor === undefined || valor === null || (typeof valor === 'string' && valor.trim() === '')) {
        return null;
    }
    return typeof valor === 'string' ? valor.trim() : valor;
}

// Sequelize embolcalla el codi de MySQL dins de parent/original. La clau única
// de PREGUNTA pot detectar duplicats que la comprovació prèvia no veu (col·lació,
// prefix de 190 caràcters o una importació concurrent).
function esDuplicatBD(error) {
    const codi = error?.original?.code || error?.parent?.code || error?.code;
    return codi === 'ER_DUP_ENTRY' || error?.name === 'SequelizeUniqueConstraintError';
}

class PreguntaService {
    async getAll() {
        return await preguntaRepository.findAll();
    }

    async getById(id) {
        const pregunta = await preguntaRepository.findById(id);
        if (!pregunta) {
            throw new AppError(404, 'La pregunta no existeix.');
        }
        return pregunta;
    }

    async create(data) {
        return await preguntaRepository.create(data);
    }

    async update(id, data) {
        const preguntaActualitzada = await preguntaRepository.update(id, data);
        if (!preguntaActualitzada) {
            throw new AppError(404, 'La pregunta no existeix.');
        }
        return preguntaActualitzada;
    }

    async delete(id) {
        const eliminat = await preguntaRepository.delete(id);
        if (!eliminat) {
            throw new AppError(404, 'La pregunta no existeix.');
        }
        return { missatge: 'Pregunta esborrada correctament.' };
    }

    // Importació JSON: accepta tant un array de preguntes com el format documentat
    // { categories: [...], preguntes: [...] }. Les categories noves es creen dins
    // de la mateixa transacció que les preguntes: no hi ha importacions parcials.
    async importarJSON(rutaFitxer) {
        let dades;
        try {
            const contingut = await fs.readFile(rutaFitxer, 'utf-8');
            dades = JSON.parse(contingut);
        } catch (error) {
            await fs.unlink(rutaFitxer).catch(() => {});
            if (error instanceof SyntaxError) {
                throw new AppError(400, 'El fitxer no conté un JSON vàlid.');
            }
            throw new AppError(400, 'No s\'ha pogut llegir el fitxer pujat.');
        }

        let categories = [];
        let preguntes;
        if (Array.isArray(dades)) {
            preguntes = dades;
        } else if (dades && typeof dades === 'object' && Array.isArray(dades.preguntes)) {
            preguntes = dades.preguntes;
            categories = Array.isArray(dades.categories) ? dades.categories : [];
        } else {
            await fs.unlink(rutaFitxer).catch(() => {});
            throw new AppError(400, 'El JSON ha de ser una llista de preguntes o un objecte amb "preguntes".');
        }

        return this._importar({ categories, preguntes, rutaFitxer, format: 'json' });
    }

    // Importació JSON directa des del cos HTTP (un objecte, un array o { categories, preguntes }).
    async importarJSONDades(dades) {
        let categories = [];
        let preguntes = [];

        if (Array.isArray(dades)) {
            preguntes = dades;
        } else if (dades && typeof dades === 'object' && Array.isArray(dades.preguntes)) {
            preguntes = dades.preguntes;
            categories = Array.isArray(dades.categories) ? dades.categories : [];
        } else if (dades && typeof dades === 'object' && Object.keys(dades).length > 0) {
            preguntes = [dades];
        } else {
            throw new AppError(400, 'El JSON ha de ser una pregunta, un array de preguntes o un objecte amb "preguntes".');
        }

        const normalitzades = preguntes.map((item) => {
            if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
            return {
                enunciat: item.enunciat ?? item.pregunta ?? null,
                resposta_correcta: buitANull(item.resposta_correcta ?? item.respuesta_correcta),
                unitat: buitANull(item.unitat ?? item.unidad ?? item.unit),
                minimo: buitANull(item.minimo ?? item.min),
                maximo: buitANull(item.maximo ?? item.max),
                id_categoria: buitANull(item.id_categoria ?? item.categoria),
                imagen_url: buitANull(item.imagen_url),
                imagen_keyword: buitANull(item.imagen_keyword),
                imagen_alt: buitANull(item.imagen_alt)
            };
        });

        return this._importar({ categories, preguntes: normalitzades, rutaFitxer: null, format: 'json' });
    }

    // Importació CSV: mateixes validacions i mateixa transacció que el JSON.
    async importarCSV(rutaFitxer) {
        let preguntes;
        try {
            const contingut = await fs.readFile(rutaFitxer, 'utf-8');
            const files = parse(contingut, {
                bom: true,
                trim: true,
                skip_empty_lines: true,
                relax_column_count: true,
                columns: (capcalera) => capcalera.map((nom) => {
                    const clau = String(nom).trim().toLowerCase();
                    return CAPCALERES_CSV[clau] || clau;
                })
            });
            if (files.length === 0) {
                throw new Error('CSV buit');
            }
            const capcaleres = Object.keys(files[0]);
            if (!capcaleres.includes('enunciat') || !capcaleres.includes('resposta_correcta')) {
                throw new Error('Capçaleres obligatòries absents');
            }
            preguntes = files.map((fila) => ({
                enunciat: fila.enunciat ?? null,
                resposta_correcta: buitANull(fila.resposta_correcta),
                unitat: buitANull(fila.unitat),
                minimo: buitANull(fila.minimo),
                maximo: buitANull(fila.maximo),
                id_categoria: buitANull(fila.id_categoria),
                imagen_url: buitANull(fila.imagen_url),
                imagen_keyword: buitANull(fila.imagen_keyword),
                imagen_alt: buitANull(fila.imagen_alt)
            }));
        } catch (error) {
            await fs.unlink(rutaFitxer).catch(() => {});
            throw new AppError(400, 'El fitxer CSV no és vàlid o no té les capçaleres esperades.');
        }

        return this._importar({ categories: [], preguntes, rutaFitxer, format: 'csv' });
    }

    // Pipeline compartit per JSON i CSV. Totes les categories i preguntes vàlides
    // s'escriuen en una única transacció: si falla qualsevol operació de BD,
    // no queda cap importació parcial. Les preguntes invàlides es descarten i
    // s'informen amb el format documentat { index, errors }.
    async _importar({ categories, preguntes, rutaFitxer, format }) {
        const descartades = [];
        const categoriesDescartades = [];
        const categoriesCreades = [];
        let importades = 0;

        const clauDuplicat = (enunciat, id_categoria) =>
            `${String(enunciat).trim().toLocaleLowerCase('ca')}|${id_categoria}`;

        try {
            return await sequelize.transaction(async (transaccio) => {
                const opcions = { transaction: transaccio };

                // Categories existents: es reutilitzen, no se'n crea cap de duplicada.
                const categoriesBD = await categoryRepository.findAll({
                    attributes: ['id_categoria', 'nom_categoria'],
                    ...opcions
                });
                const categoriesPerNom = new Map();
                const idsCategoria = new Set();
                categoriesBD.forEach((c) => {
                    categoriesPerNom.set(String(c.nom_categoria).trim().toLocaleLowerCase('ca'), c.id_categoria);
                    idsCategoria.add(Number(c.id_categoria));
                });

                for (const [index, categoria] of categories.entries()) {
                    const validacio = CrearCategoriaImportDTO.safeParse(categoria);
                    if (!validacio.success) {
                        categoriesDescartades.push({
                            index,
                            errors: validacio.error.issues.map(
                                (issue) => `categories.${index}.${issue.path.join('.')}: ${issue.message}`
                            )
                        });
                        continue;
                    }

                    const nom = validacio.data.nom_categoria.trim();
                    const nomClau = nom.toLocaleLowerCase('ca');
                    const idSollicitat = validacio.data.id_categoria !== undefined
                        ? Number(validacio.data.id_categoria)
                        : null;

                    if (categoriesPerNom.has(nomClau)) {
                        // Ja existeix una categoria amb aquest nom: la reutilitzem.
                        continue;
                    }
                    if (idSollicitat !== null && idsCategoria.has(idSollicitat)) {
                        // L'id existeix però el nom és diferent: no canviem dades existents.
                        categoriesPerNom.set(nomClau, idSollicitat);
                        continue;
                    }

                    const dadesCategoria = { nom_categoria: nom };
                    if (idSollicitat !== null) dadesCategoria.id_categoria = idSollicitat;
                    const creada = await categoryRepository.create(dadesCategoria, opcions);
                    categoriesPerNom.set(nomClau, creada.id_categoria);
                    idsCategoria.add(Number(creada.id_categoria));
                    categoriesCreades.push({ id_categoria: creada.id_categoria, nom_categoria: nom });
                }

                // El CSV pot portar el nom de la categoria en lloc de l'id.
                const preguntesPreparades = preguntes.map((pregunta, index) => {
                    const preparada = { ...pregunta };
                    const valorCategoria = preparada.id_categoria;
                    if (typeof valorCategoria === 'string' && valorCategoria.trim() !== '' && !/^\d+$/.test(valorCategoria.trim())) {
                        const idPerNom = categoriesPerNom.get(valorCategoria.trim().toLocaleLowerCase('ca'));
                        preparada.id_categoria = idPerNom === undefined ? valorCategoria.trim() : idPerNom;
                    } else if (valorCategoria !== null && valorCategoria !== undefined && valorCategoria !== '') {
                        preparada.id_categoria = Number(valorCategoria);
                    }
                    return { index, preparada };
                });

                const valides = [];
                preguntesPreparades.forEach(({ index, preparada }) => {
                    const { valid, errors } = validarPregunta(preparada);
                    const errorsFinals = [...errors];
                    if (Number.isInteger(Number(preparada.id_categoria)) &&
                        !idsCategoria.has(Number(preparada.id_categoria))) {
                        errorsFinals.push('id_categoria no existeix a CATEGORIA.');
                    }
                    if (errorsFinals.length > 0) {
                        descartades.push({ index, errors: errorsFinals });
                    } else {
                        valides.push({ index, dades: normalitzarPregunta(preparada) });
                    }
                });

                // Duplicats dins del fitxer i contra el banc existent.
                const enunciatsBD = await preguntaRepository.findEnunciats(opcions);
                const clausVistes = new Set(
                    enunciatsBD.map((p) => clauDuplicat(p.enunciat, p.id_categoria))
                );
                const perImportar = [];
                valides.forEach(({ index, dades }) => {
                    const clau = clauDuplicat(dades.enunciat, dades.id_categoria);
                    if (clausVistes.has(clau)) {
                        descartades.push({ index, errors: ['enunciat duplicat (mateixa categoria).'] });
                        return;
                    }
                    clausVistes.add(clau);
                    perImportar.push({ index, dades });
                });

                if (perImportar.length > 0) {
                    try {
                        await preguntaRepository.bulkCreate(perImportar.map((f) => f.dades), opcions);
                        importades = perImportar.length;
                    } catch (error) {
                        if (!esDuplicatBD(error)) throw error;

                        // Un INSERT multi-fila de MySQL falla sencer: no s'ha
                        // desat cap pregunta. Reintentem fila a fila dins de la
                        // MATEIXA transacció per descartar només les que xoquen
                        // amb la clau única i conservar la resta del fitxer.
                        for (const { index, dades } of perImportar) {
                            try {
                                await preguntaRepository.create(dades, opcions);
                                importades += 1;
                            } catch (errorFila) {
                                if (!esDuplicatBD(errorFila)) throw errorFila;
                                descartades.push({
                                    index,
                                    errors: ['enunciat duplicat a la base de dades (mateixa categoria).']
                                });
                            }
                        }
                    }
                }

                return {
                    total: preguntes.length,
                    importades,
                    descartades,
                    categoriesCreades,
                    categoriesDescartades,
                    format
                };
            });
        } finally {
            // El fitxer pujat és temporal tant si la importació acaba bé com malament.
            if (rutaFitxer) {
                await fs.rm(rutaFitxer, { force: true }).catch(() => {});
            }
        }
    }

    // Exportació JSON en el mateix format que accepta la importació.
    async exportarJSON() {
        const [categories, preguntes] = await Promise.all([
            categoryRepository.findAll(),
            preguntaRepository.findAll()
        ]);

        return {
            categories: categories.map((c) => ({
                id_categoria: c.id_categoria,
                nom_categoria: c.nom_categoria
            })),
            preguntes: preguntes.map(PreguntaResponseDTO)
        };
    }

    // Exportació CSV del banc de preguntes, amb el nom de la categoria.
    async exportarCSV() {
        const preguntes = await preguntaRepository.findAll();
        const contingut = stringify(preguntes.map(PreguntaResponseDTO), {
            header: true,
            delimiter: ',',
            columns: {
                id_pregunta: 'id_pregunta',
                enunciat: 'enunciat',
                resposta_correcta: 'resposta_correcta',
                unitat: 'unitat',
                minimo: 'minimo',
                maximo: 'maximo',
                id_categoria: 'id_categoria',
                nom_categoria: 'nom_categoria',
                imagen_url: 'imagen_url',
                imagen_keyword: 'imagen_keyword',
                imagen_alt: 'imagen_alt'
            }
        });

        return {
            nomFitxer: 'Preguntes_HowMuchLive.csv',
            contingut
        };
    }
}

module.exports = new PreguntaService();
