const categoryService = require('../services/category.service.js');
const { CrearCategoriaDTO,
    ActualitzarCategoriaDTO,
    CategoriaResponseDTO
} = require("../dtos/category.dto.js");
const { enviarError } = require("../utils/http-error.js");
const AppError = require("../utils/app-error.js");

function parseIdPositiu(rawId) {
    const id = Number(rawId);
    if (!Number.isInteger(id) || id <= 0) {
        throw new AppError(400, "L'identificador de categoria ha de ser un enter positiu.");
    }
    return id;
}

class CategoryController {
    async getAll(req, res) {
      try {
        const categories = await categoryService.getAll();
        res.json(categories.map(CategoriaResponseDTO));
      } catch (error) {
        return enviarError(res, error);
      }
    }

    async getById(req, res) {
        try {
            const id = parseIdPositiu(req.params.id);
            const categoria = await categoryService.getById(id);
            return res.json(CategoriaResponseDTO(categoria));
        } catch (error) {
            return enviarError(res, error);
        }
    }

    async create(req, res) {
        try {
            const validation = CrearCategoriaDTO.safeParse(req.body);

            if (!validation.success) {
                return res.status(400).json({
                    errors: validation.error.issues
                });
            }

            const categoria = await categoryService.create(validation.data);
            return res.status(201).json(CategoriaResponseDTO(categoria));
        } catch (error) {
            return enviarError(res, error);
        }
    }

    async update(req, res) {
        try {
            const id = parseIdPositiu(req.params.id);
            const validation = ActualitzarCategoriaDTO.safeParse(req.body);

            if (!validation.success) {
                return res.status(400).json({
                    errors: validation.error.issues
                });
            }

            const categoria = await categoryService.update(id, validation.data);
            return res.json(CategoriaResponseDTO(categoria));
        } catch (error) {
            return enviarError(res, error);
        }
    }

    async delete(req, res) {
        try {
            const id = parseIdPositiu(req.params.id);
            const resultat = await categoryService.delete(id);
            return res.status(200).json(resultat);
        } catch (error) {
           
            return enviarError(res, error);
        }
    }
}

module.exports = new CategoryController();