const express = require("express");

const db = require("../database");

const {
    requireAuth,
    requireAdmin
} = require("../middleware/auth");

const router = express.Router();


/*
    GET /api/categories
*/

router.get("/", (req, res) => {

    const categories = db.prepare(`
        SELECT
            categories.id,
            categories.name,
            categories.description,
            COUNT(products.id) AS product_count

        FROM categories

        LEFT JOIN products
            ON products.category_id = categories.id

        GROUP BY categories.id

        ORDER BY categories.name ASC
    `).all();

    res.json(categories);
});


/*
    POST /api/categories
*/

router.post(
    "/",
    requireAuth,
    requireAdmin,
    (req, res) => {

        const {
            name,
            description
        } = req.body;

        if (!name || !name.trim()) {

            return res.status(400).json({
                error: "Le nom est obligatoire."
            });

        }

        try {

            const result = db.prepare(`
                INSERT INTO categories
                (
                    name,
                    description
                )

                VALUES (?, ?)
            `).run(
                name.trim(),
                description?.trim() || ""
            );

            const category = db.prepare(`
                SELECT *
                FROM categories
                WHERE id = ?
            `).get(
                result.lastInsertRowid
            );

            res.status(201).json(category);

        } catch (error) {

            console.error(error);

            res.status(409).json({
                error: "Cette catégorie existe déjà."
            });
        }
    }
);


/*
    PUT /api/categories/:id
*/

router.put(
    "/:id",
    requireAuth,
    requireAdmin,
    (req, res) => {

        const {
            name,
            description
        } = req.body;

        if (!name || !name.trim()) {

            return res.status(400).json({
                error: "Le nom est obligatoire."
            });

        }

        const category = db.prepare(`
            SELECT id
            FROM categories
            WHERE id = ?
        `).get(req.params.id);

        if (!category) {

            return res.status(404).json({
                error: "Catégorie introuvable."
            });

        }

        db.prepare(`
            UPDATE categories

            SET
                name = ?,
                description = ?

            WHERE id = ?
        `).run(
            name.trim(),
            description?.trim() || "",
            req.params.id
        );

        res.json({
            message: "Catégorie modifiée."
        });
    }
);


/*
    DELETE /api/categories/:id
*/

router.delete(
    "/:id",
    requireAuth,
    requireAdmin,
    (req, res) => {

        const category = db.prepare(`
            SELECT id
            FROM categories
            WHERE id = ?
        `).get(req.params.id);

        if (!category) {

            return res.status(404).json({
                error: "Catégorie introuvable."
            });

        }

        /*
            On vérifie si des produits
            utilisent cette catégorie.
        */

        const products = db.prepare(`
            SELECT COUNT(*) AS count
            FROM products
            WHERE category_id = ?
        `).get(req.params.id);


        if (products.count > 0) {

            return res.status(409).json({
                error:
                    "Impossible de supprimer cette catégorie car des produits l'utilisent."
            });

        }


        db.prepare(`
            DELETE FROM categories
            WHERE id = ?
        `).run(req.params.id);


        res.json({
            message: "Catégorie supprimée."
        });
    }
);


module.exports = router;