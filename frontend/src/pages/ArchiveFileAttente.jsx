import { useEffect, useState } from 'react';
import { API_BASE } from '../config/api';

// Must match the prefix used for this router in server.js
const QUEUE_API = '/file-attente';

const STATUTS = {
  en_attente: 'En attente',
  en_consultation: 'En consultation',
  en_paiement: 'En paiement',
  termine: 'Terminé',
  hors_file: "Hors file d'attente",
};

const DOC_LABELS = {
  maladie: 'Certificat de maladie',
  arret_travail: 'Arrêt de travail',
  bonne_sante: 'Certificat de bonne santé',
  mariage: 'Certificat de mariage',
  bilan: 'Bilan biologique',
};

async function api(path) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
  });
  if (!res.ok) throw new Error(`Erreur ${res.status}`);
  return res.json();
}

const JOURS_PAR_PAGE = 10;

const formatJour = (jour) =>
  new Date(`${jour}T00:00:00`).toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });

// Same colors and theme event as the sidebar
const LIGHT = { bg: '#F0F4F8', surface: '#FFFFFF', border: '#E2E8F0', text: '#0F2942', teal: '#0E7490', active: '#CFFAFE', red: '#DC2626' };
const DARK = { bg: '#0D1520', surface: '#141E2E', border: '#253047', text: '#E2EAF4', teal: '#22D3EE', active: '#083344', red: '#F87171' };

export default function ArchiveFileAttente() {
  const [jours, setJours] = useState([]);
  const [jour, setJour] = useState('');
  const [liste, setListe] = useState([]);
  const [loading, setLoading] = useState(false);
  const [erreur, setErreur] = useState('');
  const [dark, setDark] = useState(() => localStorage.getItem('med-theme') === 'dark');
  const [page, setPage] = useState(1);
  const C = dark ? DARK : LIGHT;
  const card = { background: C.surface, border: `1px solid ${C.border}`, borderRadius: 16, padding: 16 };

  useEffect(() => {
    const handler = (e) => setDark(e.detail);
    window.addEventListener('med-theme-change', handler);
    return () => window.removeEventListener('med-theme-change', handler);
  }, []);

  useEffect(() => {
    api(`${QUEUE_API}/archive`)
      .then((data) => {
        setJours(data);
        if (data.length) setJour(data[0].jour);
      })
      .catch((e) => setErreur(e.message));
  }, []);

  useEffect(() => {
    if (!jour) return;
    let actif = true; // ignore a slow response for a previously selected day
    setLoading(true);
    setListe([]);
    setErreur('');
    api(`${QUEUE_API}/archive/${jour}`)
      .then((data) => actif && setListe(data))
      .catch((e) => actif && setErreur(e.message))
      .finally(() => actif && setLoading(false));
    return () => { actif = false; };
  }, [jour]);

  // When a day is picked with the date field, show the page that contains it
  useEffect(() => {
    const index = jours.findIndex((j) => j.jour === jour);
    if (index >= 0) setPage(Math.floor(index / JOURS_PAR_PAGE) + 1);
  }, [jour, jours]);

  const totalPages = Math.max(1, Math.ceil(jours.length / JOURS_PAR_PAGE));
  const joursVisibles = jours.slice((page - 1) * JOURS_PAR_PAGE, page * JOURS_PAR_PAGE);

  const boutonPage = (disabled) => ({
    padding: '6px 12px', borderRadius: 8, background: 'transparent',
    border: `1px solid ${C.border}`, color: C.text,
    cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.4 : 1,
  });

  return (
    <div style={{ padding: 24, color: C.text, background: C.bg, minHeight: '100%' }}>
      <h1>Archive des files d'attente</h1>
      {erreur && <p style={{ color: C.red }}>{erreur}</p>}

      <div style={{ display: 'grid', gridTemplateColumns: '300px 1fr', gap: 24, alignItems: 'start' }}>
        <aside style={card}>
          <input
            type="date"
            value={jour}
            onChange={(e) => setJour(e.target.value)}
            style={{ width: '100%', boxSizing: 'border-box', marginBottom: 12, padding: 8, colorScheme: dark ? 'dark' : 'light' }}
          />
          {joursVisibles.map((j) => (
            <button
              key={j.jour}
              onClick={() => setJour(j.jour)}
              style={{
                display: 'flex', justifyContent: 'space-between', width: '100%',
                gap: 8, textAlign: 'left', padding: 10, marginBottom: 6, borderRadius: 10, cursor: 'pointer',
                border: 'none', color: C.text,
                background: j.jour === jour ? C.active : 'transparent',
              }}
            >
              <span>{formatJour(j.jour)}</span>
              <strong>{j.total}</strong>
            </button>
          ))}

          {totalPages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
              <button onClick={() => setPage(page - 1)} disabled={page <= 1} style={boutonPage(page <= 1)}>
                ← Préc.
              </button>
              <span>{page} / {totalPages}</span>
              <button onClick={() => setPage(page + 1)} disabled={page >= totalPages} style={boutonPage(page >= totalPages)}>
                Suiv. →
              </button>
            </div>
          )}
        </aside>

        <section style={card}>
          {jour && <h2 style={{ marginTop: 0 }}>{formatJour(jour)}</h2>}
          {loading ? (
            <p>Chargement...</p>
          ) : liste.length === 0 ? (
            <p>Aucun patient pour cette journée.</p>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ color: C.teal }}>
                  <th>N°</th><th>Patient</th><th>Statut</th><th>Médecin</th><th>Documents</th><th>Payé</th>
                </tr>
              </thead>
              <tbody>
                {liste.map((p, i) => (
                  <tr key={p.id} style={{ borderTop: `1px solid ${C.border}` }}>
                    <td style={{ padding: '10px 0' }}>{i + 1}</td>
                    <td>
                      {p.prenom} {p.nom}
                      {!!p.est_urgent && <span style={{ color: C.red, marginLeft: 8 }}>Urgent</span>}
                    </td>
                    <td>{STATUTS[p.statut] || p.statut}</td>
                    <td>{p.medecin ? `Dr ${p.medecin}` : '—'}</td>
                    <td>{p.documents?.length ? p.documents.map((t) => DOC_LABELS[t] || t).join(', ') : '—'}</td>
                    <td>{p.montant_paye != null ? `${p.montant_paye} DA` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}