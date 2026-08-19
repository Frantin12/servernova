require("dotenv").config();
const fs = require("fs");
const path = require("path");

const express = require("express");
const cors = require("cors");

const authRoutes =
    require("./routes/auth");

const productRoutes =
    require("./routes/products");

const categoryRoutes =
    require("./routes/categories");

const orderRoutes =
    require("./routes/orders");

const customerRoutes =
    require("./routes/customers");

const dashboardRoutes =
    require("./routes/dashboard");

const addressRoutes =
    require("./routes/addresses");

require("./database");


const app = express();


/* MIDDLEWARE */

app.use(cors({
    origin: "https://kaleidoscopic-torte-cb3b58.netlify.app",
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true
}));

app.options("*", cors());

app.use(
    express.json()
);


/* ROUTES */

app.use(
    "/api/auth",
    authRoutes
);

app.use(
    "/api/products",
    productRoutes
);

app.use(
    "/api/categories",
    categoryRoutes
);

app.use(
    "/api/orders",
    orderRoutes
);

app.use(
    "/api/customers",
    customerRoutes
);

app.use(
    "/api/dashboard",
    dashboardRoutes
);

app.use(
    "/api/addresses",
    addressRoutes
);


/* TEST SERVEUR */

app.get(
    "/api",
    (req, res) => {

        res.json({
            name: "NovaShop API",
            status: "online"
        });

    }
);

app.get("/admin/download-database", (req, res) => {

    const databasePath = path.join(
        __dirname,
        "../database/novashop.db"
    );

    if (!fs.existsSync(databasePath)) {
        return res.status(404).send("Base de données introuvable");
    }

    res.download(databasePath, "novashop.db");

});


/* 404 */

app.use(
    (req, res) => {

        res.status(404).json({
            error: "Route introuvable"
        });

    }
);


/* START */

const PORT = process.env.PORT || 3000;

app.listen(
    PORT,
    "0.0.0.0",
    () => {

        console.log(
            `NovaShop API lancée sur le port ${PORT}`
        );

    }
);
