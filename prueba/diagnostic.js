const { crearConnexio, verificarConnexio, tancarConnexio } = require('./utils/db');
const { explicarError } = require('./utils/errors');

async function diagnosticarConnexio() {
    let connection;

    try{
        connection = await crearConnexio();
        await verificarConnexio(connection);

         const [info] = await connection.execute(`
        SELECT
            VERSION() AS versio,
            DATABASE() AS bd_actual,
            NOW() AS data_hora
        `);

        console.log('Informació del servidor:');
        console.log(` Versió MySQL: ${info[0].versio}`);
        console.log(` Base de dades: ${info[0].bd_actual}`);
        console.log(` Data/Hora: ${info[0].data_hora.toLocaleString('ca-ES')}`);

        const [taulesFiles] = await connection.query('SHOW TABLES');
        
        if (taulesFiles.length === 0) {
            console.log('(No hi ha cap taula creada en aquesta base de dades)');
        } else {
            console.log(`Taules (${taulesFiles.length}): `);   
        }

        for (const fila of taulesFiles) {
            const nomTaula = Object.values(fila)[0];
            console.log(` - ${nomTaula}`);
        }

        console.log('\n✓ Tot correcte!');
        
    }catch (error) {
        const errorExplicat = await explicarError(error);
        console.error('Títol:', errorExplicat.titol);
        console.error(errorExplicat.solucio);

         process.exitCode = 1;
 
    } finally {
        await tancarConnexio(connection);
    }
}
diagnosticarConnexio();