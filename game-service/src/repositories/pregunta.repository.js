const { Op } = require('sequelize');
const Pregunta = require('../models/pregunta.model.js');
const Categoria = require('../models/category.model.js');

const INCLUDE_CATEGORIA = [{ model: Categoria, as: 'categoria' }];

class PreguntaRepository {
    async findAll(options = {}) {
        return Pregunta.findAll({ include: INCLUDE_CATEGORIA, ...options });
    }

    async findById(id, options = {}) {
        return Pregunta.findByPk(id, { include: INCLUDE_CATEGORIA, ...options });
    }

    async create(data, options = {}) {
        return Pregunta.create(data, options);
    }

    async bulkCreate(files, options = {}) {
        return Pregunta.bulkCreate(files, { validate: true, ...options });
    }

    async update(id, data, options = {}) {
        const pregunta = await Pregunta.findByPk(id, options);
        if (!pregunta) return null;
        return pregunta.update(data, options);
    }

    async delete(id, options = {}) {
        const pregunta = await Pregunta.findByPk(id, options);
        if (!pregunta) return null;
        await pregunta.destroy(options);
        return true;
    }

    // Compte de preguntes d'una categoria. S'accepta una transacció perquè
    // el bloqueig d'esborrat de categoria sigui atòmic (RAD-2).
    async countByCategoryId(id_categoria, options = {}) {
        return Pregunta.count({ where: { id_categoria }, ...options });
    }

    async findByEnunciat(enunciat, options = {}) {
        return Pregunta.findOne({ where: { enunciat }, ...options });
    }

    // Enunciats existents per detectar duplicats abans d'importar (case-insensitive).
    async findEnunciats(options = {}) {
        return Pregunta.findAll({
            attributes: ['id_pregunta', 'enunciat', 'id_categoria'],
            raw: true,
            ...options
        });
    }

    async countByIds(ids, options = {}) {
        if (!ids.length) return 0;
        return Pregunta.count({ where: { id_pregunta: { [Op.in]: ids } }, ...options });
    }
}

module.exports = new PreguntaRepository();
