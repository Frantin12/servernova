const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const db = require("../database");
const { requireAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET;
const SESSION_HOURS = 8;
const MAX_ADMINS = 2;
const EMAIL_TOKEN_HOURS = 24;
const RESET_TOKEN_MINUTES = 30;

function normalizeEmail(email) {
    return String(email || "").trim().toLowerCase();
}

function publicUser(user) {
    return {
        id: user.id, email: user.email, role: user.role,
        first_name: user.first_name || "", last_name: user.last_name || "",
        phone: user.phone || "", email_verified: Boolean(user.email_verified),
        created_at: user.created_at
    };
}

function createSession(user, req) {
    const jti = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + SESSION_HOURS * 3600 * 1000).toISOString();
    db.prepare(`
        INSERT INTO sessions (user_id, jti, user_agent, ip_address, expires_at)
        VALUES (?, ?, ?, ?, ?)
    `).run(user.id, jti, req.get("user-agent") || "", req.ip || "", expiresAt);

    const token = jwt.sign(
        { id: user.id, email: user.email, role: user.role, jti },
        JWT_SECRET,
        { expiresIn: `${SESSION_HOURS}h` }
    );
    return { token, expiresAt };
}

/* Premier admin. À désactiver/supprimer après le premier setup en production. */
router.post("/setup", async (req, res) => {
    const email = normalizeEmail(req.body.email);
    const password = String(req.body.password || "");
    if (!email || !password) return res.status(400).json({ error: "Email et mot de passe requis" });

    const existingAdmin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
    if (existingAdmin) return res.status(403).json({ error: "Un administrateur existe déjà" });

    if (password.length < 8) return res.status(400).json({ error: "Le mot de passe doit contenir au moins 8 caractères" });

    try {
        const hash = await bcrypt.hash(password, 12);
        const result = db.prepare(`
            INSERT INTO users (email, password_hash, role, email_verified)
            VALUES (?, ?, 'admin', 1)
        `).run(email, hash);
        res.status(201).json({ message: "Administrateur créé", id: result.lastInsertRowid });
    } catch {
        res.status(409).json({ error: "Impossible de créer le compte" });
    }
});

/* Promotion d'un client existant en administrateur (réservé aux admins). Limité à MAX_ADMINS admins au total. */
router.put("/promote/:id", requireAuth, requireAdmin, (req, res) => {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId)) return res.status(400).json({ error: "Identifiant invalide" });

    const target = db.prepare("SELECT id, role FROM users WHERE id = ?").get(targetId);
    if (!target) return res.status(404).json({ error: "Utilisateur introuvable" });
    if (target.role === "admin") return res.status(409).json({ error: "Cet utilisateur est déjà administrateur" });

    const { count: adminCount } = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'").get();
    if (adminCount >= MAX_ADMINS) {
        return res.status(403).json({ error: `Nombre maximum d'administrateurs atteint (${MAX_ADMINS})` });
    }

    db.prepare("UPDATE users SET role = 'admin', updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(targetId);
    db.prepare("UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ?").run(targetId);

    res.json({ message: "Utilisateur promu administrateur", user: publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(targetId)) });
});

/* Inscription client */
router.post("/register", async (req, res) => {
    const email = normalizeEmail(req.body.email);
    const password = String(req.body.password || "");
    const firstName = String(req.body.first_name || "").trim();
    const lastName = String(req.body.last_name || "").trim();
    const phone = String(req.body.phone || "").trim();

    if (!email || !password || !firstName || !lastName) {
        return res.status(400).json({ error: "Prénom, nom, email et mot de passe sont requis" });
    }
    if (password.length < 8) return res.status(400).json({ error: "Le mot de passe doit contenir au moins 8 caractères" });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Adresse email invalide" });

    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (existing) return res.status(409).json({ error: "Un compte existe déjà avec cet email" });

    const hash = await bcrypt.hash(password, 12);
    const verificationToken = crypto.randomBytes(32).toString("hex");
    const expires = new Date(Date.now() + EMAIL_TOKEN_HOURS * 3600 * 1000).toISOString();

    const result = db.prepare(`
        INSERT INTO users
        (email, password_hash, role, first_name, last_name, phone, email_verified,
         email_verification_token, email_verification_expires_at)
        VALUES (?, ?, 'customer', ?, ?, ?, 0, ?, ?)
    `).run(email, hash, firstName, lastName, phone, verificationToken, expires);

    // En développement, le token est retourné pour permettre de tester sans fournisseur mail.
    res.status(201).json({
        message: "Compte créé. Vérifiez votre adresse email.",
        user: publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(result.lastInsertRowid)),
        developmentVerificationToken: process.env.NODE_ENV === "production" ? undefined : verificationToken
    });
});

/* Vérification email */
router.post("/verify-email", (req, res) => {
    const token = String(req.body.token || "");
    const user = db.prepare(`
        SELECT * FROM users
        WHERE email_verification_token = ?
          AND email_verification_expires_at > datetime('now')
    `).get(token);

    if (!user) return res.status(400).json({ error: "Lien de vérification invalide ou expiré" });

    db.prepare(`
        UPDATE users SET email_verified = 1,
        email_verification_token = NULL,
        email_verification_expires_at = NULL,
        updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `).run(user.id);

    res.json({ message: "Adresse email vérifiée" });
});

/* Connexion */
router.post("/login", async (req, res) => {
    const email = normalizeEmail(req.body.email);
    const password = String(req.body.password || "");
    if (!email || !password) return res.status(400).json({ error: "Email et mot de passe requis" });

    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
        return res.status(401).json({ error: "Identifiants incorrects" });
    }

    const session = createSession(user, req);
    res.json({ message: "Connexion réussie", token: session.token, expiresAt: session.expiresAt, user: publicUser(user) });
});

/* Session actuelle */
router.get("/me", requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

/* Déconnexion de la session actuelle */
router.post("/logout", requireAuth, (req, res) => {
    db.prepare("UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP WHERE id = ?").run(req.session.id);
    res.json({ message: "Déconnexion réussie" });
});

/* Déconnexion de toutes les sessions */
router.post("/logout-all", requireAuth, (req, res) => {
    db.prepare("UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL").run(req.user.id);
    res.json({ message: "Toutes les sessions ont été déconnectées" });
});

/* Sessions actives */
router.get("/sessions", requireAuth, (req, res) => {
    const sessions = db.prepare(`
        SELECT id, user_agent, ip_address, created_at, expires_at
        FROM sessions
        WHERE user_id = ? AND revoked_at IS NULL AND expires_at > datetime('now')
        ORDER BY created_at DESC
    `).all(req.user.id);
    res.json(sessions);
});

router.delete("/sessions/:id", requireAuth, (req, res) => {
    const result = db.prepare(`
        UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP
        WHERE id = ? AND user_id = ?
    `).run(req.params.id, req.user.id);
    if (!result.changes) return res.status(404).json({ error: "Session introuvable" });
    res.json({ message: "Session révoquée" });
});

/* Modification du profil */
router.put("/me", requireAuth, (req, res) => {
    const firstName = String(req.body.first_name || "").trim();
    const lastName = String(req.body.last_name || "").trim();
    const phone = String(req.body.phone || "").trim();

    if (!firstName || !lastName) return res.status(400).json({ error: "Prénom et nom requis" });

    db.prepare(`
        UPDATE users SET first_name = ?, last_name = ?, phone = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `).run(firstName, lastName, phone, req.user.id);

    res.json({ user: publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id)) });
});

/* Changement de mot de passe */
router.put("/password", requireAuth, async (req, res) => {
    const current = String(req.body.current_password || "");
    const next = String(req.body.new_password || "");
    if (!current || !next) return res.status(400).json({ error: "Les deux mots de passe sont requis" });
    if (next.length < 8) return res.status(400).json({ error: "Le nouveau mot de passe doit contenir au moins 8 caractères" });

    const user = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(req.user.id);
    if (!(await bcrypt.compare(current, user.password_hash))) {
        return res.status(401).json({ error: "Mot de passe actuel incorrect" });
    }

    const hash = await bcrypt.hash(next, 12);
    db.prepare("UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(hash, req.user.id);
    db.prepare("UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ?").run(req.user.id);
    res.json({ message: "Mot de passe modifié. Toutes les sessions ont été déconnectées." });
});

/* Demande de réinitialisation */
router.post("/forgot-password", (req, res) => {
    const email = normalizeEmail(req.body.email);
    const user = db.prepare("SELECT id FROM users WHERE email = ?").get(email);

    // Même réponse dans tous les cas pour éviter l'énumération des comptes.
    const response = { message: "Si un compte correspond à cette adresse, une procédure de réinitialisation a été préparée." };
    if (!user) return res.json(response);

    const token = crypto.randomBytes(32).toString("hex");
    const expires = new Date(Date.now() + RESET_TOKEN_MINUTES * 60 * 1000).toISOString();
    db.prepare(`
        UPDATE users SET password_reset_token = ?, password_reset_expires_at = ?
        WHERE id = ?
    `).run(token, expires, user.id);

    if (process.env.NODE_ENV !== "production") response.developmentResetToken = token;
    res.json(response);
});

/* Réinitialisation */
router.post("/reset-password", async (req, res) => {
    const token = String(req.body.token || "");
    const password = String(req.body.password || "");
    if (password.length < 8) return res.status(400).json({ error: "Le mot de passe doit contenir au moins 8 caractères" });

    const user = db.prepare(`
        SELECT id FROM users
        WHERE password_reset_token = ?
          AND password_reset_expires_at > datetime('now')
    `).get(token);

    if (!user) return res.status(400).json({ error: "Token invalide ou expiré" });

    const hash = await bcrypt.hash(password, 12);
    db.prepare(`
        UPDATE users SET password_hash = ?, password_reset_token = NULL,
        password_reset_expires_at = NULL, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `).run(hash, user.id);
    db.prepare("UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ?").run(user.id);

    res.json({ message: "Mot de passe réinitialisé. Vous pouvez vous reconnecter." });
});

module.exports = router;