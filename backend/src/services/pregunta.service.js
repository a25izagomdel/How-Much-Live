const fs = require('fs/promises');
const categoryRepository = require('../repositories/category.repository');
const preguntaRepository = require('../repositories/pregunta.repository');
const { validarPregunta } = require('../dtos/pregunta.dto');
const AppError = require('../utils/app-error.js');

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
        // Aquí podries afegir lògica de negoci addicional si fos necessària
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

    async importarJSON(rutaFitxer) {
        //Llegir el fitxer des del disc dur de forma asíncrona amb fs.promises
        let contingut;
        try {
            contingut = await fs.readFile(rutaFitxer, 'utf-8');
        } catch (error) {
            throw new AppError(400, "No s'ha pogut llegir el fitxer pujat.");
        }

        //Convertir el text del fitxer a un objecte JavaScript amb JSON.parse
        let dades;
        try {
            dades = JSON.parse(contingut);
        } catch (error) {
            // Si el fitxer té una coma mal posada o no és un JSON real, esborrem el fitxer temporal i avisem
            await fs.unlink(rutaFitxer).catch(() => {});
            throw new AppError(400, 'El fitxer no conté un JSON vàlid.');
        }

        // Comprovem que el JSON contingui una llista [...] i no un sol objecte {...} o un text
        if (!Array.isArray(dades)) {
            await fs.unlink(rutaFitxer).catch(() => {});
            throw new AppError(400, 'El fitxer JSON ha de contenir una llista (array) de preguntes.');
        }

        //Carreguem totes les categories de la base de dades per saber quins IDs existeixen realment
        const categories = await categoryRepository.findAll();
        // Guardem els IDs en un 'Set' perquè comprovar si existeixen sigui instantani
        const idsCategories = new Set(categories.map(c => c.id_categoria));

        // Preparem dues llistes buides per fer el recompte final
        const guardades = [];
        const descartades = [];

        //Recorrem les preguntes del JSON una per una
        for (let i = 0; i < dades.length; i++) {
            const item = dades[i];

            // Cridem la funció validarPregunta() del DTO per revisar tipus de dades i rangs (minimo/maximo)
            const { valid, errors } = validarPregunta(item);

            // Si les dades bàsiques són correctes, comprovem també que l'id_categoria existeixi a MariaDB
            if (valid && !idsCategories.has(item.id_categoria)) {
                errors.push(`La categoria amb id_categoria=${item.id_categoria} no existeix.`);
            }

            // Si la pregunta té algun error (de format o de categoria inexistent), la descartem
            if (!valid || errors.length > 0) {
                descartades.push({
                    fila: i + 1, // Guardem en quina posició del JSON estava per facilitar la correcció
                    enunciat: item?.enunciat || '(Sense enunciat)',
                    motius: errors // Llista amb tots els motius pels quals s'ha rebutjat
                });
                continue; // Saltem a la següent pregunta del bucle sense desar aquesta
            }

            //Si ha passat totes les validacions, la desem a la base de dades mitjançant Sequelize
            try {
                const novaPregunta = await preguntaRepository.create({
                    enunciat: item.enunciat.trim(),
                    resposta_correcta: item.resposta_correcta,
                    unitat: item.unitat,
                    minimo: item.minimo,
                    maximo: item.maximo,
                    id_categoria: item.id_categoria
                });
                // L'afegim a la llista de preguntes guardades amb èxit
                guardades.push(novaPregunta);
            } catch (error) {
                // Si Sequelize llança algun error inesperat en desar, la posem a descartades amb el motiu
                descartades.push({
                    fila: i + 1,
                    enunciat: item.enunciat,
                    motius: [error.message]
                });
            }
        }

        //Netegem el fitxer temporal que havia pujat multer a la carpeta 'uploads/'
        await fs.unlink(rutaFitxer).catch(() => {});

        //Retornem l'informe complet al Controller perquè l'enviï al client (Vue o Thunder Client)
        return {
            total: dades.length,
            guardades: guardades.length,
            descartades: descartades.length,
            motius: descartades
        };
    }
}

module.exports = new PreguntaService();