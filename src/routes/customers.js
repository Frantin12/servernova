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

        const customers = db.prepare(`
            SELECT

                users.id,
                users.email,
                users.first_name,
                users.last_name,
                users.phone,
                users.email_verified,
                users.created_at,

                COUNT(orders.id) AS order_count,

                COALESCE(
                    SUM(orders.total),
                    0
                ) AS total_spent

            FROM users

            LEFT JOIN orders
                ON orders.user_id = users.id

            WHERE users.role = 'customer'

            GROUP BY users.id

            ORDER BY users.created_at DESC
        `).all();


        res.json(customers);

    }
);


module.exports = router;