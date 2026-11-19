const CategoryModel = require('../models/category.model');
const PreguntaModel = require('../models/pregunta.model');
const preguntaRepository = require('../repositories/pregunta.repository');
const categoryRepository = require('../repositories/category.repository');

class CategoryService {
    async getAll() {
        return await CategoryModel.findAll({
            include: { model: PreguntaModel, as: 'preguntes' }
        });
    }

     async getById(id_categoria) {
        const categoria = await categoryRepository.findById(id_categoria);
        if (!categoria) {
            throw new Error('La categoria no existeix.');
        }
        return categoria;
    }

     async create(data) {
        return await categoryRepository.create(data);
    }

    async update(id, data) {
        const categoriaActualitzada = await categoryRepository.update(id, data);
        if (!categoriaActualitzada) {
            throw new Error('La categoria no existeix.');
        }
        return categoriaActualitzada;
    }

    async delete(id_categoria) {
        const categoria = await categoryRepository.findById(id_categoria);
        if (!categoria) {
            throw new Error('La categoria no existeix.');
        }

        // Comprovar si té preguntes associades
        const quantitatPreguntes = await preguntaRepository.countByCategoryId(id_categoria);
        if (quantitatPreguntes > 0) {
            throw new Error('No es pot esborrar una categoria que té preguntes associades.');
        }

        await categoria.destroy();
        return { missatge: 'Categoria esborrada correctament.' };
    }
}

module.exports = new CategoryService();