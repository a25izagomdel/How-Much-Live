const Pregunta = require('../models/pregunta.model.js');
const Categoria = require('../models/category.model.js');

class PreguntaRepository {
    async findAll() {
        // Consulta amb include per obtenir la categoria relacionada
        return await Pregunta.findAll({ 
            include: [{ model: Categoria, as: 'categoria' }] 
        });
    }

    async findById(id) {
        return await Pregunta.findByPk(id, { 
            include: [{ model: Categoria, as: 'categoria' }] 
        });
    }

    async create(data) {
        return await Pregunta.create(data);
    }

    async update(id, data) {
        const pregunta = await Pregunta.findByPk(id);
        if (!pregunta) return null;
        return await pregunta.update(data);
    }

    async delete(id) {
        const pregunta = await Pregunta.findByPk(id);
        if (!pregunta) return null;
        await pregunta.destroy();
        return true;
    }

    // Aquest mètode ja l'estaves utilitzant al servei de categories!
    async countByCategoryId(id_categoria) {
        return await PreguntaModel.count({ where: { id_categoria } });
    }
}

module.exports = new PreguntaRepository();