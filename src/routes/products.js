const express = require("express");

const db = require("../database");

const {
    requireAuth,
    requireAdmin
} = require("../middleware/auth");

const router = express.Router();


/*
    GET /api/products

    Liste publique des produits
*/

router.get("/", (req, res) => {

    const products =
        db.prepare(`
            SELECT
                products.id,
                products.name,
                products.description,
                products.price,
                products.stock,
                products.image,
                categories.name AS category

            FROM products

            LEFT JOIN categories
                ON products.category_id = categories.id

            ORDER BY products.id DESC
        `).all();


    res.json(products);

});


/*
    GET /api/products/:id
*/

router.get("/:id", (req, res) => {

    const product =
        db.prepare(`
            SELECT
                products.id,
                products.name,
                products.description,
                products.price,
                products.stock,
                products.image,
                categories.name AS category

            FROM products

            LEFT JOIN categories
                ON products.category_id = categories.id

            WHERE products.id = ?
        `).get(req.params.id);


    if (!product) {

        return res.status(404).json({
            error: "Produit introuvable"
        });

    }


    res.json(product);

});


/*
    POST /api/products

    ADMIN UNIQUEMENT
*/

router.post(
    "/",
    requireAuth,
    requireAdmin,
    (req, res) => {

        const {
            name,
            description,
            price,
            stock,
            category_id,
            image
        } = req.body;


        if (
            !name ||
            price === undefined ||
            stock === undefined
        ) {

            return res.status(400).json({
                error: "Informations produit manquantes"
            });

        }


        if (
            Number(price) < 0 ||
            Number(stock) < 0
        ) {

            return res.status(400).json({
                error: "Prix ou stock invalide"
            });

        }


        const result =
            db.prepare(`
                INSERT INTO products
                (
                    name,
                    description,
                    price,
                    stock,
                    category_id,
                    image
                )

                VALUES (?, ?, ?, ?, ?, ?)
            `).run(
                name,
                description || "",
                Number(price),
                Number(stock),
                category_id || null,
                image || null
            );


        const product =
            db.prepare(`
                SELECT *
                FROM products
                WHERE id = ?
            `).get(
                result.lastInsertRowid
            );


        res.status(201).json(product);

    }
);


/*
    PUT /api/products/:id

    ADMIN UNIQUEMENT
*/

router.put(
    "/:id",
    requireAuth,
    requireAdmin,
    (req, res) => {

        const {
            name,
            description,
            price,
            stock,
            category_id,
            image
        } = req.body;


        const existing =
            db.prepare(`
                SELECT id
                FROM products
                WHERE id = ?
            `).get(req.params.id);


        if (!existing) {

            return res.status(404).json({
                error: "Produit introuvable"
            });

        }


        db.prepare(`
            UPDATE products

            SET
                name = ?,
                description = ?,
                price = ?,
                stock = ?,
                category_id = ?,
                image = ?

            WHERE id = ?
        `).run(
            name,
            description || "",
            Number(price),
            Number(stock),
            category_id || null,
            image || null,
            req.params.id
        );


        const product =
            db.prepare(`
                SELECT *
                FROM products
                WHERE id = ?
            `).get(req.params.id);


        res.json(product);

    }
);


/*
    DELETE /api/products/:id

    ADMIN UNIQUEMENT
*/

router.delete(
    "/:id",
    requireAuth,
    requireAdmin,
    (req, res) => {

        const result =
            db.prepare(`
                DELETE FROM products
                WHERE id = ?
            `).run(req.params.id);


        if (result.changes === 0) {

            return res.status(404).json({
                error: "Produit introuvable"
            });

        }


        res.json({
            message: "Produit supprimé"
        });

    }
);


module.exports = router;