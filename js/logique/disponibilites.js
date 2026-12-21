// Disponibilités (F-150 à F-154) : horaires de travail répétés, calendriers importés, créneaux occupés et libres.
// Fonctions pures. Heures "hh:mm" ("24:00" = minuit en fin de journée), dates locales AAAA-MM-JJ (4.3).

import { ajouterJours, lundiDe, joursEntre } from './dates.js';

const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const enHeure = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Rien d'enregistré : { plages: [], calendriers: [] }.
export function normaliserDisponibilites(d) {
  return { plages: d?.plages ?? [], calendriers: d?.calendriers ?? [] };
}

// --- Horaires répétés (F-150) ---

// Saisie -> { plage, erreurs }. jours : 1 = lundi ... 7 = dimanche ; du et au facultatifs (période de travail).
export function validerPlage(saisie) {
  const plage = {
    titre: String(saisie.titre ?? '').trim().slice(0, 40) || 'Travail',
    jours: [...new Set((saisie.jours ?? []).map(Number))].filter((j) => j >= 1 && j <= 7).sort((a, b) => a - b),
    debut: saisie.debut ?? '', fin: saisie.fin ?? '', du: saisie.du || null, au: saisie.au || null,
  };
  const erreurs = {};
  if (!plage.jours.length) erreurs.jours = 'Choisis au moins un jour.';
  if (!HEURE.test(plage.debut) || !HEURE.test(plage.fin)) erreurs.heures = 'Donne une heure de début et une heure de fin.';
  else if (plage.fin <= plage.debut) erreurs.heures = "L'heure de fin doit être après l'heure de début. Pour une nuit, crée deux horaires.";
  if ((plage.du && !DATE.test(plage.du)) || (plage.au && !DATE.test(plage.au))) erreurs.periode = 'Date invalide.';
  else if (plage.du && plage.au && plage.au < plage.du) erreurs.periode = 'La fin de la période doit être après son début.';
  return { plage, erreurs };
}

const jourSemaine = (date) => joursEntre(lundiDe(date), date) + 1; // 1 = lundi

// --- Créneaux occupés et libres (F-152, F-153) ---

// Créneaux occupés d'un jour, par heure : [{ debut, fin, titre }].
export function occupationsDuJour(disponibilites, date) {
  const { plages, calendriers } = normaliserDisponibilites(disponibilites);
  const jour = jourSemaine(date);
  return [
    ...plages.filter((p) => p.jours.includes(jour) && (!p.du || date >= p.du) && (!p.au || date <= p.au)),
    ...calendriers.flatMap((c) => c.evenements.filter((e) => e.date === date)),
  ].map(({ debut, fin, titre }) => ({ debut, fin, titre }))
    .sort((a, b) => a.debut.localeCompare(b.debut) || a.fin.localeCompare(b.fin));
}

// Créneaux qui se chevauchent réunis en un seul, titres sans doublon (dessin de la semaine).
export function fusionnerOccupations(occupations) {
  const blocs = [];
  for (const o of occupations) {
    const dernier = blocs[blocs.length - 1];
    if (dernier && o.debut < dernier.fin) {
      if (o.fin > dernier.fin) dernier.fin = o.fin;
      if (!dernier.titres.includes(o.titre)) dernier.titres.push(o.titre);
    } else blocs.push({ debut: o.debut, fin: o.fin, titres: [o.titre] });
  }
  return blocs.map(({ debut, fin, titres }) => ({ debut, fin, titre: titres.join(', ') }));
}

// Créneaux libres d'une journée, d'au moins "minimum" minutes, entre deux heures.
export function creneauxLibres(occupations, { debut = '06:00', fin = '22:00', minimum = 30 } = {}) {
  const libres = [];
  let position = minutes(debut);
  const limite = minutes(fin);
  const ajouter = (jusqua) => { if (jusqua - position >= minimum) libres.push({ debut: enHeure(position), fin: enHeure(jusqua) }); };
  for (const o of fusionnerOccupations(occupations)) {
    ajouter(Math.min(minutes(o.debut), limite));
    position = Math.max(position, minutes(o.fin));
  }
  ajouter(limite);
  return libres;
}

// Créneaux occupés qui chevauchent une séance (1 h si sa durée est inconnue) ; [] si elle n'a pas d'heure.
export function conflits(heure, duree_s, occupations) {
  if (!heure) return [];
  const debut = minutes(heure);
  const fin = debut + (duree_s || 3600) / 60;
  return occupations.filter((o) => minutes(o.debut) < fin && minutes(o.fin) > debut);
}

// Place d'un créneau occupé dans une grille { heureDebut, heureFin, pxParHeure }, ou null s'il est hors de la grille.
export function placeOccupation(o, { heureDebut, heureFin, pxParHeure }) {
  const debut = Math.max(minutes(o.debut), heureDebut * 60);
  const fin = Math.min(minutes(o.fin), heureFin * 60);
  if (fin <= debut) return null;
  return { haut_px: Math.round(((debut - heureDebut * 60) / 60) * pxParHeure), hauteur_px: Math.round(((fin - debut) / 60) * pxParHeure) };
}

// --- Calendriers importés (F-151) ---

// "g19525 (1).ics" -> "g19525" : un fichier téléchargé une deuxième fois met à jour le même calendrier.
export function nomCalendrier(nomFichier, nomInterne = null) {
  // L'export de Nantes nomme tous ses calendriers "Calendar" : le nom du fichier (le groupe) les distingue.
  const interne = String(nomInterne ?? '').trim();
  const base = String(nomFichier ?? '').replace(/\.[a-z0-9]+$/i, '').replace(/\s*\(\d+\)$/, '').trim();
  return ((/^(calendar|calendrier|agenda)$/i.test(interne) ? '' : interne) || base || 'Calendrier').slice(0, 60);
}

// Ajoute un calendrier, ou remplace celui qui a le même identifiant (bouton Mettre à jour) ou le même nom.
export function placerCalendrier(disponibilites, calendrier, idRemplace = null) {
  const d = normaliserDisponibilites(disponibilites);
  const ancien = d.calendriers.find((c) => (idRemplace ? c.id === idRemplace : c.nom === calendrier.nom));
  if (!ancien) return { ...d, calendriers: [...d.calendriers, calendrier] };
  const nouveau = { ...calendrier, id: ancien.id, nom: ancien.nom };
  return { ...d, calendriers: d.calendriers.map((c) => (c === ancien ? nouveau : c)) };
}

// Période gardée à l'import : 30 jours passés et un peu plus d'un an à venir.
export function periodeImport(aujourdhui) {
  return { du: ajouterJours(aujourdhui, -30), au: ajouterJours(aujourdhui, 400) };
}

// --- Emploi du temps à côté du plan (F-155) ---

// Séances d'un bloc qui chevauchent un créneau occupé, réunies par case (jour, heure, titre) :
// [{ jour, heure, titre, avec: [titres], lundis: [semaines touchées] }], dans l'ordre de la semaine.
// semaines : [{ lundi, seances: [{ jour, heure, titre, sport, duree_s }] }].
export function chevauchementsDuBloc(semaines, disponibilites) {
  const cases = new Map();
  for (const { lundi, seances } of semaines) {
    for (const s of seances) {
      if (!s.heure || s.sport === 'REPOS') continue;
      const genes = conflits(s.heure, s.duree_s, occupationsDuJour(disponibilites, ajouterJours(lundi, s.jour - 1)));
      if (!genes.length) continue;
      const cle = `${s.jour}|${s.heure}|${s.titre}`;
      if (!cases.has(cle)) cases.set(cle, { jour: s.jour, heure: s.heure, titre: s.titre, avec: [], lundis: [] });
      const c = cases.get(cle);
      for (const g of genes) if (!c.avec.includes(g.titre)) c.avec.push(g.titre);
      if (!c.lundis.includes(lundi)) c.lundis.push(lundi);
    }
  }
  return [...cases.values()].sort((a, b) => a.jour - b.jour || a.heure.localeCompare(b.heure));
}

// Vrai si au moins un horaire ou un calendrier est enregistré.
export function aDesDisponibilites(disponibilites) {
  const { plages, calendriers } = normaliserDisponibilites(disponibilites);
  return plages.length + calendriers.length > 0;
}
