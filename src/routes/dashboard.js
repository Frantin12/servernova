const express = require("express");

const db = require("../database");

const {
    requireAuth,
    requireAdmin
} = require("../middleware/auth");

const router = express.Router();


router.get(
    "/",
    requireAuth,
    requireAdmin,
    (req, res) => {

        const products = db.prepare(`
            SELECT COUNT(*) AS count
            FROM products
        `).get().count;


        const customers = db.prepare(`
            SELECT COUNT(*) AS count
            FROM users
            WHERE role = 'customer'
        `).get().count;


        const orders = db.prepare(`
            SELECT COUNT(*) AS count
            FROM orders
        `).get().count;


        const revenue = db.prepare(`
            SELECT
                COALESCE(
                    SUM(total),
                    0
                ) AS total

            FROM orders

            WHERE status != 'cancelled'
        `).get().total;


        const lowStock = db.prepare(`
            SELECT
                id,
                name,
                stock

            FROM products

            WHERE stock <= 3

            ORDER BY stock ASC
        `).all();


        const recentOrders = db.prepare(`
            SELECT
                orders.id,
                orders.status,
                orders.total,
                orders.created_at,
                users.email AS customer_email

            FROM orders

            LEFT JOIN users
                ON users.id = orders.user_id

            ORDER BY orders.created_at DESC

            LIMIT 5
        `).all();


        res.json({

            statistics: {
                products,
                customers,
                orders,
                revenue
            },

            lowStock,

            recentOrders

        });

    }
);


module.exports = router;