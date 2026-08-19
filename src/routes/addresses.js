const express = require("express");
const db = require("../database");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

router.get("/", requireAuth, (req, res) => {
    res.json(db.prepare(`
        SELECT * FROM addresses WHERE user_id = ?
        ORDER BY is_default DESC, created_at DESC
    `).all(req.user.id));
});

router.post("/", requireAuth, (req, res) => {
    const {
        label="Adresse", first_name, last_name, line1, line2="",
        postal_code, city, country="France", phone="", is_default=false
    } = req.body;

    if (!first_name || !last_name || !line1 || !postal_code || !city || !country) {
        return res.status(400).json({ error: "Les champs obligatoires de l'adresse sont manquants" });
    }

    const create = db.transaction(() => {
        if (is_default) db.prepare("UPDATE addresses SET is_default = 0 WHERE user_id = ?").run(req.user.id);
        const result = db.prepare(`
            INSERT INTO addresses
            (user_id,label,first_name,last_name,line1,line2,postal_code,city,country,phone,is_default)
            VALUES (?,?,?,?,?,?,?,?,?,?,?)
        `).run(
            req.user.id, String(label).trim(), String(first_name).trim(), String(last_name).trim(),
            String(line1).trim(), String(line2).trim(), String(postal_code).trim(),
            String(city).trim(), String(country).trim(), String(phone).trim(), is_default ? 1 : 0
        );
        return result.lastInsertRowid;
    });

    const id = create();
    res.status(201).json(db.prepare("SELECT * FROM addresses WHERE id = ?").get(id));
});

router.put("/:id", requireAuth, (req, res) => {
    const existing = db.prepare("SELECT id FROM addresses WHERE id = ? AND user_id = ?").get(req.params.id, req.user.id);
    if (!existing) return res.status(404).json({ error: "Adresse introuvable" });

    const {
        label="Adresse", first_name, last_name, line1, line2="",
        postal_code, city, country="France", phone="", is_default=false
    } = req.body;

    if (!first_name || !last_name || !line1 || !postal_code || !city || !country) {
        return res.status(400).json({ error: "Les champs obligatoires de l'adresse sont manquants" });
    }

    const update = db.transaction(() => {
        if (is_default) db.prepare("UPDATE addresses SET is_default = 0 WHERE user_id = ?").run(req.user.id);
        db.prepare(`
            UPDATE addresses SET label=?, first_name=?, last_name=?, line1=?, line2=?,
            postal_code=?, city=?, country=?, phone=?, is_default=?
            WHERE id=? AND user_id=?
        `).run(
            String(label).trim(), String(first_name).trim(), String(last_name).trim(),
            String(line1).trim(), String(line2).trim(), String(postal_code).trim(),
            String(city).trim(), String(country).trim(), String(phone).trim(), is_default ? 1 : 0,
            req.params.id, req.user.id
        );
    });
    update();
    res.json(db.prepare("SELECT * FROM addresses WHERE id = ?").get(req.params.id));
});

router.delete("/:id", requireAuth, (req, res) => {
    const result = db.prepare("DELETE FROM addresses WHERE id = ? AND user_id = ?").run(req.params.id, req.user.id);
    if (!result.changes) return res.status(404).json({ error: "Adresse introuvable" });
    res.json({ message: "Adresse supprimée" });
});

router.post("/:id/default", requireAuth, (req, res) => {
    const address = db.prepare("SELECT id FROM addresses WHERE id = ? AND user_id = ?").get(req.params.id, req.user.id);
    if (!address) return res.status(404).json({ error: "Adresse introuvable" });
    const tx = db.transaction(() => {
        db.prepare("UPDATE addresses SET is_default = 0 WHERE user_id = ?").run(req.user.id);
        db.prepare("UPDATE addresses SET is_default = 1 WHERE id = ? AND user_id = ?").run(req.params.id, req.user.id);
    });
    tx();
    res.json({ message: "Adresse par défaut mise à jour" });
});

module.exports = router;
