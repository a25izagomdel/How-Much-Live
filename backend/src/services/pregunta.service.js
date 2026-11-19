const preguntaRepository = require('../repositories/pregunta.repository');

class PreguntaService {
    async getAll() {
        return await preguntaRepository.findAll();
    }

    async getById(id) {
        const pregunta = await preguntaRepository.findById(id);
        if (!pregunta) {
            throw new Error('La pregunta no existeix.');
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
            throw new Error('La pregunta no existeix.');
        }
        return preguntaActualitzada;
    }

    async delete(id) {
        const eliminat = await preguntaRepository.delete(id);
        if (!eliminat) {
            throw new Error('La pregunta no existeix.');
        }
        return { missatge: 'Pregunta esborrada correctament.' };
    }
}

module.exports = new PreguntaService();