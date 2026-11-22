const { z } = require('zod');

const nomCategoria = z.string().trim().min(1, 'nom_categoria no pot estar buit').max(100);

const CrearCategoriaDTO = z.object({
    nom_categoria: nomCategoria
});

const ActualitzarCategoriaDTO = z.object({
    nom_categoria: nomCategoria
});

function CategoriaResponseDTO(categoria) {
    return {
        id_categoria: categoria.id_categoria,
        nom_categoria: categoria.nom_categoria
    };
}

module.exports = {
    CrearCategoriaDTO,
    ActualitzarCategoriaDTO,
    CategoriaResponseDTO
};
