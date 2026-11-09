const { crearConnexio, tancarConnexio, verificarConnexio } = require('./utils/db');
async function exempleComplet() {
 let connection;
 try {
    // 1. ESTABLIR I VERIFICAR LA CONNEXIÓ (seccions 6.3 i 4.1)
    connection = await crearConnexio();
    await verificarConnexio(connection);

    // 2. INSERIR UN LLIBRE AMB UNA CONSULTA PARAMETRITZADA
    // Cada ? es substitueix pel valor corresponent de l'array
    const [result] = await connection.execute(
        'INSERT INTO howmuch.PARTICIPANTS ( nom, codi_partida) VALUES (?, ?)',
        ['Joan Sales', 1003]
    );
    console.log('Participants inserit amb id:', result.insertId);

    // 3. RECUPERAR AQUEST LLIBRE PEL SEU id
    const [files] = await connection.execute(
        'SELECT nom, codi_partida FROM howmuch.PARTICIPANTS WHERE id_participant = ?',[result.insertId]
    );
    console.log(`Participant recuperat: ${files[0].nom} - ${files[0].codi_partida}\n`);

    // 4. LLISTAR TOTS ELS LLIBRES ORDENATS PER ANY
    const [participants] = await connection.execute(
        'SELECT id_participant, nom, codi_partida ' +
        'FROM howmuch.PARTICIPANTS ORDER BY codi_partida'
    );
    console.log(`${participants.length} participants a la base de dades:`);

    for (const { codi_partida, nom } of participants) {
        console.log(` ${codi_partida} · ${nom}`);
    }

    console.log('\n✓ Tot correcte!');
 
} catch (error) {
    console.error('\n✗ Error:', error.code, '-', error.message);
 
} finally {
    await tancarConnexio(connection);
 }
}
exempleComplet();