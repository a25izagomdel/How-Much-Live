// Configuració de Sequelize.
// Reutilitza EXACTAMENT les mateixes variables d'entorn que el pool de mysql2
// (config/database.js) perquè totes dues capes parlin amb la mateixa BD.
// L'esquema és propietat de database/init.sql i de les migracions: aquí NO es crida sync().
const { Sequelize } = require('sequelize');
const dbConfig = require('./database.js');

const sequelize = new Sequelize(
  dbConfig.database,
  dbConfig.user,
  dbConfig.password,
  {
    host: dbConfig.host,
    port: Number(dbConfig.port) || 3306,
    dialect: 'mysql',
    // mysql2 no accepta 'Z'; Sequelize necessita el format +00:00.
    timezone: dbConfig.timezone === 'Z' ? '+00:00' : (dbConfig.timezone || '+00:00'),
    logging: false,
    define: { timestamps: false }
  }
);

module.exports = sequelize;
