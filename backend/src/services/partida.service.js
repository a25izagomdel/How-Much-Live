const PartidaRepository =  require('../repositories/partida.repository.js');

class PartidaService {

    constructor() {
        this.repository = new PartidaRepository();
    }

    async getAll() {
        return this.repository.findAll();
    }

    async getById(id){
        const partida = await this.repository.findById(id);

        if(!partida){
            throw new Error("Partida no encontrada");
        
        }

        return partida;
    }

    async create(data){

        const existing = await this.repository.findByCodigo(
            data.codi_partida
        );

        if (existing) {
            throw new Error("El codigo de partida ya existe");    
        }

        return this.repository.create(data);
    }


    async updateStatus(id, estat) {
        const partida = await this.getById(id);

        if (partida.estat === "acabada") {
            throw new Error("No puedes modificar una partida acabada");
        }

        return this.repository.updateStatus(id, estat);
    }

    async delete(id) {
        await this.getById(id);

        return this.repository.delete(id);
    }



}

module.exports = PartidaService;