// Configuració de l'adaptador readonly de catàleg. Els valors són exclusivament
// variables d'entorn: Cap secret al codi ni als logs. Si falta alguna variable,
// el servei arrenca igualment però les operacions de catàleg fallen segur.
function configuracioCatalog() {
    return {
        host: process.env.CATALOG_DB_HOST,
        port: process.env.CATALOG_DB_PORT,
        user: process.env.CATALOG_DB_USER,
        password: process.env.CATALOG_DB_PASSWORD,
        database: process.env.CATALOG_DB_NAME,
        connectionLimit: process.env.CATALOG_DB_CONNECTION_LIMIT
    };
}

function catalogConfigurat() {
    const config = configuracioCatalog();
    return Boolean(
        config.host && config.port && config.user &&
        config.password && config.database
    );
}

module.exports = { configuracioCatalog, catalogConfigurat };
