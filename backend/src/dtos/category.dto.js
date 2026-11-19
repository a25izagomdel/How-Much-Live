const { z } = require("zod");

const CrearCategoriaDTO = z.object({
    nom_categoria: z.string().min(1).max(100),
});

const ActualitzarCategoriaDTO = z.object({
    nom_categoria: z.string().min(1).max(100)
});

function CategoriaResponseDTO(categoria) {
    return {
        id_categoria: categoria.id_categoria,
        nom_categoria: categoria.nom_categoria,
    };
}

module.exports = {
    CrearCategoriaDTO,
    ActualitzarCategoriaDTO,
    CategoriaResponseDTO
};
