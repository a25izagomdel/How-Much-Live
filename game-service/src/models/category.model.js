const { DataTypes } = require('sequelize');
const sequelize = require('../config/sequelize.js');

// Model sobre la taula CATEGORIA existent a database/init.sql (sense sync()).
const CategoriaModel = sequelize.define('Categoria', {
    id_categoria: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },
    nom_categoria: {
        type: DataTypes.STRING(100),
        allowNull: false,
        validate: {
            notEmpty: { msg: 'El nom de la categoria no pot estar buit.' },
            len: {
                args: [1, 100],
                msg: 'El nom de la categoria no pot superar els 100 caràcters.'
            }
        }
    }
}, {
    tableName: 'CATEGORIA',
    timestamps: false
});

module.exports = CategoriaModel;
