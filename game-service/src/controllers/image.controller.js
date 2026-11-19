const { UnsplashService } = require("../services/unsplash.service.js");
const { enviarError } = require("../utils/http-error.js");

const unsplashService = new UnsplashService();

class ImageController {
  static async search(req, res) {
    try {
      const q = typeof req.query.q === "string" ? req.query.q.trim() : "";

      if (!q) {
        return res.status(400).json({
          error: "Cal indicar un terme de cerca (?q=...)",
        });
      }

      const imatge = await unsplashService.buscarImatge(q);

      if (!imatge || !imatge.url) {
        return res.json({
          url: null,
          alt: null,
          keyword: q,
          author: null,
          found: false,
        });
      }

      return res.json({
        url: imatge.url,
        alt: imatge.alt,
        keyword: imatge.keyword,
        author: imatge.author,
        found: true,
      });
    } catch (error) {
      return enviarError(res, error);
    }
  }
}

module.exports = ImageController;
