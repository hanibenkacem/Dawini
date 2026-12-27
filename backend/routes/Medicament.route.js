const express = require('express')
const router = express.Router()
const consultation = require('../controllers/Consultation.controller')
const verifytoken = require('../middlewares/AuthMiddleware')
const db = require('../db/db')

// Requires the `manuel` column (run once):
//   ALTER TABLE medicaments ADD COLUMN manuel TINYINT(1) NOT NULL DEFAULT 0;

const toUpper = (v) => (v || "").toString().trim().toLocaleUpperCase("fr");

router.get("/search", async (req, res) => {
  const q = req.query.q;

  if (!q) return res.json([]);
  try {
    const [rows] = await db.promise().query(
      `SELECT id, DENOMINATION_COMMUNE_INTERNATIONALE, NOM_DE_MARQUE, FORME, DOSAGE, manuel
       FROM medicaments
       WHERE NOM_DE_MARQUE LIKE ? OR DENOMINATION_COMMUNE_INTERNATIONALE LIKE ?
       LIMIT 10`,
      [`%${q}%`, `%${q}%`]
    );

    res.json(rows);
  } catch (err) {
    console.error("Search error:", err);
    res.status(500).json({ error: "Database error" });
  }
});

// Persists a medicament the doctor typed in manually, so it shows up in
// /search next time. Everything is stored in UPPERCASE (same as the imported
// data) and flagged manuel = 1. Skips the insert if the same name + dosage +
// forme already exists (case-insensitive) and returns the existing row.
router.post("/", verifytoken, async (req, res) => {
  const nom = toUpper(req.body.NOM_DE_MARQUE);
  const dci = toUpper(req.body.DENOMINATION_COMMUNE_INTERNATIONALE);
  const forme = toUpper(req.body.FORME);
  const dosage = toUpper(req.body.DOSAGE);

  if (!nom) {
    return res.status(400).json({ message: "Le nom commercial est obligatoire." });
  }

  try {
    const [existing] = await db.promise().query(
      `SELECT id, DENOMINATION_COMMUNE_INTERNATIONALE, NOM_DE_MARQUE, FORME, DOSAGE, manuel
       FROM medicaments
       WHERE LOWER(TRIM(NOM_DE_MARQUE)) = LOWER(?)
         AND LOWER(TRIM(COALESCE(DOSAGE, ''))) = LOWER(?)
         AND LOWER(TRIM(COALESCE(FORME, ''))) = LOWER(?)
       LIMIT 1`,
      [nom, dosage, forme]
    );

    if (existing.length > 0) {
      return res.json({ ...existing[0], alreadyExists: true });
    }

    const [result] = await db.promise().query(
      `INSERT INTO medicaments
         (NOM_DE_MARQUE, DENOMINATION_COMMUNE_INTERNATIONALE, FORME, DOSAGE, manuel)
       VALUES (?, ?, ?, ?, 1)`,
      [nom, dci, forme, dosage]
    );

    res.status(201).json({
      id: result.insertId,
      NOM_DE_MARQUE: nom,
      DENOMINATION_COMMUNE_INTERNATIONALE: dci,
      FORME: forme,
      DOSAGE: dosage,
      manuel: 1,
    });
  } catch (err) {
    console.error("Add medicament error:", err);
    res.status(500).json({ message: "Erreur lors de l'ajout du médicament." });
  }
});

module.exports = router