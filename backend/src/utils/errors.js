const mysql = require('mysql2/promise');
const database = require('../config/database.js')

 function explicarError(error) {
    
    switch (error.code) {

        case 'ECONNREFUSED':
            return {
                titol: `No hi ha cap servidor escoltant al port ${database.port}.`,
                solucio: `Comproba si el docker esta en funcionament. `
            }

        case 'ENOTFOUND ':
            return {
                titol: `El host ${database.host} no es correcte.`,
                solucio: `Comproba si el host es correcte. `
            }
        

        case 'ER_ACCESS_DENIED_ERROR ':
            return {
                titol: `Usuari o contrasenya incorrectes`,
                solucio: `Torna a probar o utilitza un altre usuari.`
            }


        case 'ER_HOST_NOT_PRIVILEGED ':
            return {
                titol: ` ${database.user } no pot accedirde desde fora del contenidor`,
                solucio: `Utilitza un usuari amb permisos.`
            }
    
        
            
        case 'ER_BAD_DB_ERROR ':
            return {
                titol: `La base de dades ${database.database} no existe.`,
                solucio: `Comproba si la BBDD existeix o si esta el nom ben escrit.`
            }


        default:
            return {
                titol: `Error inesperat (${error.code || 'sese codi'})`,
                solucio: `${error.message}`
            }
    }
    
}

module.exports = explicarError;