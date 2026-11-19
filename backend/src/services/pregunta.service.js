const preguntaRepository = require('../repositories/pregunta.repository');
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
}

module.exports = new PreguntaService();