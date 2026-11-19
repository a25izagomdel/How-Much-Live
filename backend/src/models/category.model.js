const { DataTypes } = require('sequelize');
const sequelize = require('../config/sequelize.js');

const CategoriaModel = sequelize.define('Categoria', {
    id_categoria: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },
    nom_categoria: {
        type: DataTypes.STRING(100),
        allowNull: false,
        unique: {
            msg: 'El nom de la categoria ja existeix.'
        },
        validate: {
            notEmpty: { msg: 'El nom de la categoria no pot estar buit.' }
        }
    }
}, {
    tableName: 'CATEGORIA',
    timestamps: false
});

module.exports = CategoriaModel;