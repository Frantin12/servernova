const jwt = require("jsonwebtoken");
const db = require("../database");

const JWT_SECRET = process.env.JWT_SECRET;

function requireAuth(req, res, next) {
    const authorization = req.headers.authorization;
    if (!authorization) return res.status(401).json({ error: "Authentification requise" });

    const parts = authorization.split(" ");
    if (parts.length !== 2 || parts[0] !== "Bearer") {
        return res.status(401).json({ error: "Token invalide" });
    }

    try {
        const payload = jwt.verify(parts[1], JWT_SECRET);
        if (!payload.jti) return res.status(401).json({ error: "Session invalide, veuillez vous reconnecter" });

        const session = db.prepare(`
            SELECT id, user_id, expires_at, revoked_at
            FROM sessions
            WHERE jti = ? AND user_id = ?
        `).get(payload.jti, payload.id);

        if (!session || session.revoked_at || new Date(session.expires_at).getTime() <= Date.now()) {
            return res.status(401).json({ error: "Session expirée ou révoquée" });
        }

        const user = db.prepare(`
            SELECT id, email, role, first_name, last_name, phone, email_verified, created_at
            FROM users WHERE id = ?
        `).get(payload.id);

        if (!user) return res.status(401).json({ error: "Compte introuvable" });

        req.user = user;
        req.session = session;
        next();
    } catch {
        return res.status(401).json({ error: "Token expiré ou invalide" });
    }
}

function requireAdmin(req, res, next) {
    if (!req.user || req.user.role !== "admin") {
        return res.status(403).json({ error: "Accès administrateur requis" });
    }
    next();
}

module.exports = { requireAuth, requireAdmin };
