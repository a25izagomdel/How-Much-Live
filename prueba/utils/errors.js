
const dbConfig = require('../config/database');

async function explicarError(error){
    
    const codiError = error && error.code ? error.code : 'UNKNOWN';

    const hostActual = dbConfig.host || 'desconegut';
    const portActual = dbConfig.port || 'desconegut';
    const userActual = dbConfig.user || 'desconegut';
    const dbActual = dbConfig.database || 'desconegut';
 
        switch (codiError) {
            case 'ECONNREFUSED':
                return{
                    titol:`No hi ha res escoltant ${portActual}: contenidor aturat o port incorrecte`,
                    solucio:`Solució: Verifica si el contenidor està actiu i si el port ${portActual} és el correcte`

                };
            case 'ENOTFOUND':
                return{
                    titol:`El nom del host ${hostActual} no existeix (potser està mal escrit)`,
                    solucio:`Solució:Revisa el valor de host al fitxer de configuració`

                };
            case 'ER_ACCESS_DENIED_ERROR':
                return{
                    titol:`Usuari o contrasenya incorrectes per a ${userActual}`,
                    solucio:` Verifica que les credencials de l'usuari siguin les correctes`
                };
            case 'ER_HOST_NOT_PRIVILEGED':
                return{
                    titol:`El usuari ${userActual} no es pot connectar des de fora del contenidor`,
                    solucio:` Revisa els permisos de l'usuari de MySQL per a connexions remotes`
                };
            case 'ER_BAD_DB_ERROR':
                return{
                    titol:`La base de dades ${dbActual} no existeix`,
                    solucio:`Solució: Crea la base de dades '${dbActual}' al teu servidor de MySQL`
                };
            default:
                return{
                    titol:error.code || 'error desconegut',
                    solucio:error.messatge || 'S\'ha produït un error inesperat a la base de dades'
                };
        } 
    
}

module.exports = {
    explicarError
};