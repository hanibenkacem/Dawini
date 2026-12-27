// backend/routes/tracabilitie.route.js
// Who made each consultation, and which documents were printed.
const express = require("express");
const jwt = require("jsonwebtoken");

// Must be the same secret as in your login controller.
const SECRET = process.env.JWT_SECRET || "HANI";

const auth = (req, res, next) => {
  const token = (req.headers.authorization || "").split(" ")[1];
  try {
    req.user = jwt.verify(token, SECRET);
    next();
  } catch {
    res.status(401).json({ error: "Session expirée ou invalide." });
  }
};

// db  : your connection from ./db/db (callback style)
module.exports = (db) => {
  const router = express.Router();
  const query = (sql, params) =>
    new Promise((resolve, reject) =>
      db.query(sql, params || [], (err, result) => (err ? reject(err) : resolve(result)))
    );
  let ready = false;

  const ensureTables = async () => {
    if (ready) return;
    await query(`CREATE TABLE IF NOT EXISTS consultation_signatures (
      id_consultation INT PRIMARY KEY,
      id_medecin INT NOT NULL,
      medecin_nom VARCHAR(150) NOT NULL,
      signe_le DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
    await query(`CREATE TABLE IF NOT EXISTS documents_imprimes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      id_patient INT NOT NULL,
      id_consultation INT NULL,
      id_medecin INT NOT NULL,
      medecin_nom VARCHAR(150) NOT NULL,
      type_document VARCHAR(30) NOT NULL,
      contenu LONGTEXT NULL,
      imprime_le DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX (id_patient), INDEX (id_consultation)
    )`);
    ready = true;
  };

  // The doctor always comes from the token, never from the request body.
  const currentDoctor = async (req) => {
    const id = req.user.userId;
    const rows = await query("SELECT nom, prenom FROM utilisateurs WHERE id = ?", [id]);
    const u = rows[0] || {};
    const nom = [u.prenom, u.nom].filter(Boolean).join(" ") || `Utilisateur #${id}`;
    return { id, nom };
  };

  const handle = (fn) => async (req, res) => {
    try {
      await ensureTables();
      await fn(req, res);
    } catch (e) {
      console.error("tracabilite:", e);
      res.status(500).json({ error: "Erreur de traçabilité." });
    }
  };

  // Sign a consultation (the first signer is kept) and attach the documents
  // printed before it existed.
  router.post("/consultation/:id", auth, handle(async (req, res) => {
    const doc = await currentDoctor(req);
    await query(
      "INSERT IGNORE INTO consultation_signatures (id_consultation, id_medecin, medecin_nom) VALUES (?, ?, ?)",
      [req.params.id, doc.id, doc.nom]
    );
    const printIds = Array.isArray(req.body.printIds) ? req.body.printIds : [];
    if (printIds.length) {
      await query(
        "UPDATE documents_imprimes SET id_consultation = ? WHERE id IN (?) AND id_consultation IS NULL AND id_medecin = ?",
        [req.params.id, printIds, doc.id]
      );
    }
    res.json({ ok: true });
  }));

  // Register one print.
  router.post("/impression", auth, handle(async (req, res) => {
    const { id_patient, id_consultation, type_document, contenu } = req.body;
    if (!id_patient || !type_document) return res.status(400).json({ error: "Données manquantes." });
    const doc = await currentDoctor(req);
    const result = await query(
      `INSERT INTO documents_imprimes
        (id_patient, id_consultation, id_medecin, medecin_nom, type_document, contenu)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id_patient, id_consultation || null, doc.id, doc.nom, type_document, JSON.stringify(contenu || {})]
    );
    res.json({ id: result.insertId });
  }));

  // Everything recorded for one patient.
  router.get("/patient/:id", auth, handle(async (req, res) => {
    const documents = await query(
      "SELECT * FROM documents_imprimes WHERE id_patient = ? ORDER BY imprime_le DESC, id DESC",
      [req.params.id]
    );
    const signatures = await query(
      `SELECT s.* FROM consultation_signatures s
       JOIN consultations c ON c.id = s.id_consultation
       WHERE c.id_patient = ?`,
      [req.params.id]
    );
    res.json({ documents, signatures });
  }));

  return router;
};