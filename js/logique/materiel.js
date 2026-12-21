// Matériel et usure calculés par l'appli (lot LC2 : F-125 à F-128, D-43). Fonctions pures.
// Intervals.icu range le matériel (schéma Gear : type, name, purchased, retired, component_ids, reminders) et le matériel
// de chaque séance (Activity.gear.id) ; l'appli additionne elle-même les kilomètres et calcule l'usure.
// Distances en mètres partout (comme Activity.distance) ; la limite d'usure est celle du rappel (GearReminder.distance).

// Matériels principaux (portent les séances) et pièces proposées (types de la spécification).
export const TYPES_PRINCIPAUX = [
  { type: 'Bike', libelle: 'Vélo', sport: 'VELO' },
  { type: 'Shoes', libelle: 'Chaussures', sport: 'CAP' },
];
export const TYPES_PIECES = [
  { type: 'Chain', libelle: 'Chaîne', limite_km: 3000 },
  { type: 'Tyre', libelle: 'Pneu', limite_km: 4000 },
  { type: 'Cassette', libelle: 'Cassette', limite_km: 9000 },
  { type: 'Chainrings', libelle: 'Plateaux', limite_km: 20000 },
  { type: 'BrakePads', libelle: 'Plaquettes', limite_km: 3000 },
  { type: 'Tube', libelle: 'Chambre à air', limite_km: 5000 },
  { type: 'Cleats', libelle: 'Cales', limite_km: 5000 },
  { type: 'Cable', libelle: 'Câbles', limite_km: 10000 },
];
// Limite proposée pour des chaussures de course (une paire s'use aussi) : 700 km.
export const LIMITE_CHAUSSURES_KM = 700;

export function libelleType(type) {
  return [...TYPES_PRINCIPAUX, ...TYPES_PIECES].find((t) => t.type === type)?.libelle ?? type ?? 'Matériel';
}

// Distance (m) des séances d'un matériel (ou de plusieurs : tableau d'identifiants, F-133), à partir d'une date
// (AAAA-MM-JJ, incluse) ; toutes si "depuis" est vide. Une séance n'a qu'un matériel : elle n'est jamais comptée deux fois.
export function distanceDepuis(seances, gearIds, depuis = null) {
  const ids = new Set([].concat(gearIds));
  return seances
    .filter((s) => ids.has(s.gear_id) && (!depuis || s.date >= depuis))
    .reduce((t, s) => t + (s.distance_m ?? 0), 0);
}

// Usure d'un matériel ou d'une pièce (D-47). Une pièce compte les séances de tous les vélos qui la portent (parentIds :
// un identifiant ou un tableau, F-133) depuis sa date de pose seulement : « Remplacé » change cette date. La date de remise à zéro du rappel d'Intervals.icu
// (last_reset) n'est pas utilisée : Intervals.icu la met au jour de création du rappel, ce qui remettait le compteur
// à zéro. Un matériel principal (vélo, chaussures) compte toutes ses séances (D-44).
// Renvoie { km, limite_km, pct, depuis, rappel } ; limite et pourcentage null sans rappel de distance.
export function usure(materiel, seances, parentIds = null) {
  const rappel = (materiel.rappels ?? []).find((r) => r.distance_m > 0) ?? null;
  const depuis = parentIds ? materiel.achat ?? null : null;
  const metres = distanceDepuis(seances, parentIds ?? materiel.id, depuis);
  const km = Math.round(metres / 1000);
  const limite_km = rappel ? Math.round(rappel.distance_m / 1000) : null;
  return { km, limite_km, pct: limite_km ? Math.round((metres / rappel.distance_m) * 100) : null, depuis, rappel };
}

// Arbre du matériel en service : matériels principaux avec leurs pièces, et leur usure. Matériel retiré ignoré.
// Une pièce partagée (F-133) apparaît sous chacun de ses vélos avec le même compteur ; "parents" donne ses vélos en service.
// Les sorties faites sur un vélo retiré depuis restent comptées : la pièce les a bien faites.
export function arbreMateriel(materiels, seances) {
  const actifs = materiels.filter((m) => !m.retire);
  const parId = new Map(actifs.map((m) => [m.id, m]));
  const porteurs = new Map(); // pièce -> tous les matériels qui la portent, retirés compris
  for (const m of materiels) {
    for (const id of new Set(m.pieces_ids ?? [])) porteurs.set(id, [...(porteurs.get(id) ?? []), m]);
  }
  const porteursActifs = (id) => (porteurs.get(id) ?? []).filter((m) => !m.retire);
  return actifs
    .filter((m) => !m.est_piece && !porteursActifs(m.id).length)
    .map((m) => ({
      ...m,
      total_km: Math.round(distanceDepuis(seances, m.id) / 1000),
      usure: usure(m, seances),
      pieces: [...new Set(m.pieces_ids ?? [])].map((id) => parId.get(id)).filter(Boolean).map((p) => ({
        ...p,
        parents: porteursActifs(p.id).map((v) => ({ id: v.id, nom: v.nom })),
        usure: usure(p, seances, porteurs.get(p.id).map((v) => v.id)),
      })),
    }));
}

// Alertes (F-128) : matériels et pièces arrivés à leur limite d'usure (100 % ou plus).
// Une pièce partagée ne donne qu'une alerte, avec le nom de tous ses vélos (F-133).
export function alertesUsure(arbre) {
  const alertes = [];
  for (const m of arbre) {
    if (m.usure.pct >= 100) alertes.push({ id: m.id, nom: m.nom, type: m.type, pct: m.usure.pct, parent: null });
    for (const p of m.pieces) {
      if (p.usure.pct < 100 || p.usure.pct === null || alertes.some((a) => a.id === p.id)) continue;
      alertes.push({ id: p.id, nom: p.nom, type: p.type, pct: p.usure.pct, parent: p.parents?.map((v) => v.nom).join(', ') || m.nom });
    }
  }
  return alertes;
}

// Changements à envoyer pour qu'une pièce serve sur les vélos choisis (F-133) : [{ id, pieces_ids }], seulement pour les
// matériels en service dont la liste change. Les vélos retirés gardent leurs pièces.
export function changementsPorteurs(materiels, pieceId, parentIds) {
  const voulus = new Set(parentIds);
  return materiels
    .filter((m) => !m.est_piece && !m.retire && voulus.has(m.id) !== m.pieces_ids.includes(pieceId))
    .map((m) => ({ id: m.id, pieces_ids: voulus.has(m.id) ? [...m.pieces_ids, pieceId] : m.pieces_ids.filter((x) => x !== pieceId) }));
}

// Matériels proposés pour une séance (F-127) : vélos pour le vélo, chaussures pour la course.
export function materielsPourSport(arbre, sportCode) {
  const types = TYPES_PRINCIPAUX.filter((t) => t.sport === sportCode).map((t) => t.type);
  return arbre.filter((m) => types.includes(m.type));
}

// Limite saisie (km) -> mètres, ou erreur.
export function lireLimiteKm(texte) {
  const t = String(texte ?? '').trim().replace(/\s/g, '');
  if (!t) return { metres: null };
  if (!/^\d+$/.test(t) || Number(t) < 10 || Number(t) > 100000) return { erreur: 'Limite : un nombre de km entre 10 et 100 000.' };
  return { metres: Number(t) * 1000 };
}

// --- Dates d'achat et de pose (D-46) ---
// "Sans date de pose" est enregistré comme le 1er janvier 2000 : Intervals.icu peut refuser une date vide ou en mettre
// une à sa place ; l'appli lit toute date jusqu'à ce jour comme "sans date" (la pièce compte toutes les sorties du vélo).
export const DATE_SANS_POSE = '2000-01-01';

export function dateLue(texte) {
  const d = typeof texte === 'string' && texte.length >= 10 ? texte.slice(0, 10) : null;
  return d && d > DATE_SANS_POSE ? d : null;
}

// Formats essayés pour envoyer une date (le format attendu n'est pas documenté) : date seule, puis date et heure.
export function formatsDate(date) {
  return [date, `${date}T00:00:00`];
}
