const CategoryModel = require('../models/category.model.js');
const PreguntaModel = require('../models/pregunta.model.js');

class CategoryRepository {
    async findAll(options = {}) {
        return CategoryModel.findAll({
            include: { model: PreguntaModel, as: 'preguntes' },
            ...options
        });
    }

    async findById(id, options = {}) {
        return CategoryModel.findByPk(id, {
            include: { model: PreguntaModel, as: 'preguntes' },
            ...options
        });
    }

    async findByNom(nom, options = {}) {
        return CategoryModel.findOne({ where: { nom_categoria: nom }, ...options });
    }

    // SELECT ... FOR UPDATE dins de la transacció indicada (RAD-2/RAD-4).
    async findByIdAmbBloqueig(id, transaccio) {
        return CategoryModel.findByPk(id, {
            transaction: transaccio,
            lock: transaccio.LOCK.UPDATE
        });
    }

    async create(data, options = {}) {
        return CategoryModel.create(data, options);
    }

    async update(id, data, options = {}) {
        const categoria = await CategoryModel.findByPk(id, options);
        if (!categoria) return null;
        return categoria.update(data, options);
    }

    async countPreguntes(id, options = {}) {
        return PreguntaModel.count({ where: { id_categoria: id }, ...options });
    }

    async delete(id, options = {}) {
        const categoria = await CategoryModel.findByPk(id, options);
        if (!categoria) return null;
        await categoria.destroy(options);
        return true;
    }
}

module.exports = new CategoryRepository();
