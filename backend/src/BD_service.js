const dbConfig = require('./config/database');
const { crearConnexio, tancarConnexio, verificarConexio } = require('./utils/db');
const { consulta, obtenirConnexio, tancarPool } = require('./utils/pool.js')
const explicarError = require('./utils/errors');


async function crearPartida(partida){
    let connection;

    try {
        connection = await obtenirConnexio();
        await connection.ping();

        console.log('✓ Connexió verificada\n');

        const [comprovacio] = await connection.execute(
            'SELECT COUNT(*) AS suma FROM HowMuch WHERE codi_partida = ?',
            [partida.codigoSala]
        );

        if( comprovacio[0].suma !== 0 ){
            throw new Error("ya existe esta sala");
        }



        





    } catch (error) {
        
    }



}

