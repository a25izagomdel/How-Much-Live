const { CatalogQueryDTO } = require("../dtos/catalog.dto.js");
const { enviarError } = require("../utils/http-error.js");

function crearControladorCatalog({ catalog }) {
    return class CatalogController {
        static async categories(req, res) {
            try {
                return res.status(200).json(await catalog.categories());
            } catch (error) {
                return enviarError(res, error);
            }
        }

        static async preguntes(req, res) {
            const validacio = CatalogQueryDTO.safeParse(req.query);
            if (!validacio.success) {
                return res.status(400).json({ errors: validacio.error.issues });
            }
            try {
                // El query públic s'anomena `categoria`; el servei/repository
                // treballen amb `id_categoria`. Sense aquest mapatge el filtre
                // es perd i `/catalog/preguntes?categoria=N` torna totes les files.
                return res.status(200).json(await catalog.llistar({
                    id_categoria: validacio.data.categoria ?? null,
                    limit: validacio.data.limit,
                    offset: validacio.data.offset
                }));
            } catch (error) {
                return enviarError(res, error);
            }
        }
    };
}

module.exports = { crearControladorCatalog };
