const dbConfig = require('./config/database');
const { verificarConexio } = require('./utils/db');
const { obtenirConnexio, alliberarConnexio, tancarPool } = require('./utils/pool.js')
const explicarError = require('./utils/errors');



async function main() {
    let connection;

    try {
        console.log('Diagnòstic de la connexió a MySQL\n');
        connection = await obtenirConnexio();

        if(await verificarConexio(connection)){
            console.log('✓ El servidor respon al ping() \n');  
        }else {
            throw new Error("El ping a la conexion no ha funcionado.");   
        }

        const [info] = await connection.execute(`
        SELECT
        USER() AS user_actual,
        VERSION() AS versio,
        DATABASE() AS bd_actual,
        NOW() AS data_hora
        `);

        const [taules] = await connection.execute(`
            SHOW TABLES FROM ${dbConfig.database};`);

      

        
        console.log('Servidor:');
        console.log(`   Servidor: ${info[0].versio}`);
        console.log(`   Base de dades: ${info[0].bd_actual}`);
        console.log(`   Usuari: ${info[0].user_actual}`);
        console.log(`   Data i hora: ${info[0].data_hora.toLocaleString('ca-ES')} \n`);
       

        const noms = taules.map((fila) => Object.values(fila)[0]);
        if (noms.length === 0) {
            console.log('La base de dades no té cap taula');
        } else {
            console.log(`Taules (${noms.length}): ${noms.join(', ')}`);
        }
        
            
        
        
    } catch (error) {

        console.log(explicarError(error));
        process.exitCode = 1;
    } finally{

        if (connection) alliberarConnexio(connection);
        await tancarPool();
        console.log('\nFinalitzat');
    }
    
}

main();