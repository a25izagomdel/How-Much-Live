const { DataTypes } = require('sequelize');
const sequelize = require('../config/sequelize.js');
const CategoriaModel = require('./category.model.js');

const PreguntaModel = sequelize.define('Pregunta', {
    id_pregunta: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },
    enunciat: {
        type: DataTypes.STRING(1000),
        allowNull: false,
        validate: {
            notEmpty: { msg: 'L\'enunciat no pot estar buit.' },
        }
    },
    resposta_correcta: {
        type: DataTypes.INTEGER,
        allowNull: false,
        validate: {
            isInt: { msg: 'La resposta correcta ha de ser un nombre enter.' }
        }
    },
    unitat: {
        type: DataTypes.STRING(50),
        allowNull: true
    },
    minimo: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    maximo: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    id_categoria: {
        type: DataTypes.INTEGER,
        allowNull: false
    }
}, {
    tableName: 'PREGUNTA',
    timestamps: false
});

// Associació: Una categoria té moltes preguntes / Una pregunta pertany a una categoria
CategoriaModel.hasMany(PreguntaModel, { foreignKey: 'id_categoria', as: 'preguntes', onDelete: 'RESTRICT'});
PreguntaModel.belongsTo(CategoriaModel, { foreignKey: 'id_categoria', as: 'categoria' });

module.exports = PreguntaModel;