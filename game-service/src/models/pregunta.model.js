const { DataTypes } = require('sequelize');
const sequelize = require('../config/sequelize.js');
const CategoriaModel = require('./category.model.js');
const { aBigInt } = require('../utils/bigint.js');

// Model sobre la taula PREGUNTA existent a database/init.sql (sense sync()).
// resposta_correcta/minimo/maximo són BIGINT a l'esquema: s'usa DataTypes.BIGINT
// i es valida amb BigInt per no truncar valors fora de la precisió de Number.
const validarBigInt = (nom) => function (valor) {
    if (valor === null || valor === undefined) return;
    if (aBigInt(valor) === null) {
        throw new Error(`${nom} ha de ser un enter dins del rang BIGINT (64 bits).`);
    }
};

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
            len: {
                args: [1, 1000],
                msg: 'L\'enunciat no pot superar els 1000 caràcters.'
            }
        }
    },
    resposta_correcta: {
        type: DataTypes.BIGINT,
        allowNull: false,
        validate: { bigint: validarBigInt('resposta_correcta') }
    },
    unitat: {
        type: DataTypes.STRING(50),
        allowNull: true
    },
    minimo: {
        type: DataTypes.BIGINT,
        allowNull: true,
        validate: { bigint: validarBigInt('minimo') }
    },
    maximo: {
        type: DataTypes.BIGINT,
        allowNull: true,
        validate: { bigint: validarBigInt('maximo') }
    },
    id_categoria: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    // Columnes opcionals de database/init.sql (migració 2026-11-19_pregunta_imagen.sql).
    imagen_url: {
        type: DataTypes.STRING(500),
        allowNull: true
    },
    imagen_keyword: {
        type: DataTypes.STRING(150),
        allowNull: true
    },
    imagen_alt: {
        type: DataTypes.STRING(255),
        allowNull: true
    }
}, {
    tableName: 'PREGUNTA',
    timestamps: false,
    validate: {
        rangCorrecte() {
            const min = aBigInt(this.minimo);
            const max = aBigInt(this.maximo);
            if (min !== null && max !== null && min > max) {
                throw new Error('minimo no pot ser més gran que maximo.');
            }
        },
        respostaDinsRang() {
            const resposta = aBigInt(this.resposta_correcta);
            const min = aBigInt(this.minimo);
            const max = aBigInt(this.maximo);
            if (resposta === null) return;
            if (min !== null && resposta < min) {
                throw new Error('resposta_correcta ha d\'estar dins del rang [minimo, maximo].');
            }
            if (max !== null && resposta > max) {
                throw new Error('resposta_correcta ha d\'estar dins del rang [minimo, maximo].');
            }
        }
    }
});

// Associació 1-N: una categoria té moltes preguntes; una pregunta pertany a una categoria.
// No es fa sync(): la restricció real és la FK RESTRICT de database/init.sql;
// aquest onDelete documenta la intenció a l'ORM.
CategoriaModel.hasMany(PreguntaModel, {
    foreignKey: 'id_categoria',
    as: 'preguntes',
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT'
});
PreguntaModel.belongsTo(CategoriaModel, {
    foreignKey: 'id_categoria',
    as: 'categoria'
});

module.exports = PreguntaModel;
