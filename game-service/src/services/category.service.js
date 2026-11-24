const sequelize = require('../config/sequelize.js');
const preguntaRepository = require('../repositories/pregunta.repository.js');
const categoryRepository = require('../repositories/category.repository.js');
const AppError = require('../utils/app-error.js');

class CategoryService {
    async getAll() {
        return await categoryRepository.findAll();
    }

    async getById(id_categoria) {
        const categoria = await categoryRepository.findById(id_categoria);
        if (!categoria) {
            throw new AppError(404, 'La categoria no existeix.');
        }
        return categoria;
    }

    async create(data) {
        const nom = String(data.nom_categoria).trim();
        return sequelize.transaction(async (transaccio) => {
            const existent = await categoryRepository.findByNom(nom, { transaction: transaccio });
            if (existent) {
                throw new AppError(409, 'Ja existeix una categoria amb aquest nom.');
            }
            return categoryRepository.create({ nom_categoria: nom }, { transaction: transaccio });
        });
    }

    async update(id, data) {
        const nom = String(data.nom_categoria).trim();
        return sequelize.transaction(async (transaccio) => {
            const categoria = await categoryRepository.findByIdAmbBloqueig(id, transaccio);
            if (!categoria) {
                throw new AppError(404, 'La categoria no existeix.');
            }
            const existent = await categoryRepository.findByNom(nom, { transaction: transaccio });
            if (existent && Number(existent.id_categoria) !== Number(id)) {
                throw new AppError(409, 'Ja existeix una categoria amb aquest nom.');
            }
            return categoryRepository.update(id, { nom_categoria: nom }, { transaction: transaccio });
        });
    }

    async delete(id_categoria) {
        if (Number(id_categoria) === 8) {
            throw new AppError(409, 'No es pot esborrar la categoria General del sistema.');
        }

        return sequelize.transaction(async (transaccio) => {
            // FOR UPDATE sobre CATEGORIA: serialitza el buitjat amb imports concurrents.
            const categoria = await categoryRepository.findByIdAmbBloqueig(id_categoria, transaccio);
            if (!categoria) {
                throw new AppError(404, 'La categoria no existeix.');
            }

            const quantitatPreguntes = await preguntaRepository.countByCategoryId(id_categoria, {
                transaction: transaccio
            });
            if (quantitatPreguntes > 0) {
                throw new AppError(400, 'No es pot esborrar una categoria que té preguntes associades.');
            }

            try {
                await categoryRepository.delete(id_categoria, { transaction: transaccio });
            } catch (error) {
                const codi = error.parent?.code || error.original?.code || error.code;
                if (codi === 'ER_ROW_IS_REFERENCED_2' || codi === 'ER_ROW_IS_REFERENCED') {
                    throw new AppError(409, 'La categoria encara està sent utilitzada.');
                }
                throw error;
            }
            return { missatge: 'Categoria esborrada correctament.' };
        });
    }
}

module.exports = new CategoryService();
