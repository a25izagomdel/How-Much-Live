const CategoryModel = require('../models/category.model.js');
const PreguntaModel = require('../models/pregunta.model.js');

class CategoryRepository {
    async findAll() {
        return await CategoryModel.findAll({
            include: { model: PreguntaModel, as: 'preguntes' }
        });
    }

    async findById(id) {
        return await CategoryModel.findByPk(id, {
            include: { model: PreguntaModel, as: 'preguntes' }
        });
    }

    async create(data) {
        return await CategoryModel.create(data);
    }

    async update(id, data) {
        const categoria = await CategoryModel.findByPk(id);
        if (!categoria) return null;
        return await categoria.update(data);
    }

    async delete(id) {
        const categoria = await CategoryModel.findByPk(id);
        if (!categoria) return null;
        await categoria.destroy();
        return true;
    }
}

module.exports = new CategoryRepository();