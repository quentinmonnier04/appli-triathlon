// Séance déjà faite, saisie à la main (F-165, D-65). Fonctions pures.
// La description de l'activité contient les exercices (texte de logique/renforcement.js) puis, après une ligne vide,
// le commentaire libre (F-61). Les deux sont séparés à la lecture : modifier le commentaire garde les exercices.

import { blocExercicesVersTexte, texteVersBlocExercices, estSeanceExercices } from './renforcement.js';
import { dureeTotaleBlocs, sportVersType, formaterDureeChamp } from './seance.js';
import { ECHELLE_RPE } from './ressenti.js';

// Étiquette (external_id) des activités créées par l'appli : les seules que l'appli propose de supprimer.
export const PREFIXE_FAITE = 'faite-';
export const externalIdFaite = (date, hasard = Math.random) => `${PREFIXE_FAITE}${date}-${hasard().toString(36).slice(2, 10)}`;

// Description d'une activité -> { blocs: exercices ou null, commentaire: texte ou null }.
export function separerExercices(description) {
  const sections = String(description ?? '').replace(/\r\n/g, '\n').split(/\n[ \t]*\n/);
  const blocs = [];
  while (sections.length) {
    const bloc = texteVersBlocExercices(sections[0].trim().split('\n').map((l) => l.trim()));
    if (!bloc) break;
    blocs.push(bloc);
    sections.shift();
  }
  if (!blocs.length) return { blocs: null, commentaire: description || null };
  return { blocs, commentaire: sections.join('\n\n').trim() || null };
}

// Exercices et commentaire -> description de l'activité.
export function assemblerDescription(blocs, commentaire) {
  return [...(blocs ?? []).map(blocExercicesVersTexte), String(commentaire ?? '').trim()].filter(Boolean).join('\n\n');
}

// Durée : celle saisie ; à défaut, pour des exercices, la durée estimée (repos compris).
export function dureeFaite_s(s) {
  if (!estSeanceExercices(s)) return s.duree_s ?? null;
  return s.duree_reelle_s ?? dureeTotaleBlocs(s.blocs);
}

// Contrôles propres à une séance faite, en plus de validerSeance. jour : aujourd'hui.
export function validerSeanceFaite(s, jour) {
  const erreurs = {};
  if ((s.date ?? '') > jour) erreurs.date = "Une séance faite ne peut pas être dans le futur.";
  if (!(dureeFaite_s(s) > 0)) erreurs[estSeanceExercices(s) ? 'duree-reelle' : 'duree'] = 'Indique la durée, par exemple 1:15.';
  if (s.rpe !== null && s.rpe !== undefined && !ECHELLE_RPE.some((e) => e.valeur === s.rpe)) erreurs.rpe = 'RPE : entre 1 et 10.';
  return erreurs;
}

// Séance faite -> corps Activity (champs du schéma officiel). prevueId : séance prévue à laquelle elle correspond.
export function versActivite(s, { externalId, prevueId = null }) {
  const exercices = estSeanceExercices(s);
  const duree = dureeFaite_s(s);
  const corps = {
    start_date_local: `${s.date}T${s.heure ?? '00:00'}:00`,
    type: sportVersType(s.sport),
    name: s.titre,
    moving_time: duree,
    elapsed_time: duree,
    description: exercices ? assemblerDescription(s.blocs, s.commentaire) : String(s.description ?? '').trim(),
    external_id: externalId,
  };
  if (!exercices && s.distance_m) corps.distance = s.distance_m;
  if (s.rpe) corps.icu_rpe = s.rpe;
  if (prevueId) corps.paired_event_id = Number(prevueId);
  return corps;
}

// Champs envoyés mais absents de l'activité créée : à renvoyer par une modification. null si tout est là.
export function champsACompleter(corps, brut) {
  const manquants = ['description', 'icu_rpe', 'paired_event_id', 'distance']
    .filter((c) => corps[c] && String(brut?.[c] ?? '').trim() !== String(corps[c]).trim());
  return manquants.length ? Object.fromEntries(manquants.map((c) => [c, corps[c]])) : null;
}

// --- Modifier une séance faite (F-165, D-77) ---

// Activite -> état de l'éditeur. Exercices : la durée est la durée réelle et le commentaire a son propre champ.
export function versEditeur(a) {
  const exercices = Boolean(a.blocs?.length);
  return {
    date: a.date, heure: a.heure, sport: a.sport, titre: a.titre, blocs: a.blocs ?? [], rpe: a.rpe,
    duree_s: exercices ? null : a.duree_s, duree_reelle_s: exercices ? a.duree_s : null,
    distance_m: exercices ? null : a.distance_m,
    description: exercices ? '' : a.commentaire ?? '', commentaire: exercices ? a.commentaire ?? '' : '',
  };
}

// Seulement les champs changés, au format Activity ; un champ vidé part à null. {} si rien n'a changé. La durée se saisit
// à la minute : une durée affichée pareil garde ses secondes.
export function versModification(s, activite) {
  const avant = versActivite(versEditeur(activite), {});
  const apres = versActivite(s, {});
  const corps = {};
  for (const c of ['start_date_local', 'type', 'name', 'description']) if (apres[c] !== avant[c]) corps[c] = apres[c];
  if (formaterDureeChamp(apres.moving_time) !== formaterDureeChamp(avant.moving_time)) {
    corps.moving_time = apres.moving_time;
    corps.elapsed_time = apres.moving_time;
  }
  if (Math.round(apres.distance ?? 0) !== Math.round(avant.distance ?? 0)) corps.distance = apres.distance ?? null;
  if ((apres.icu_rpe ?? null) !== (avant.icu_rpe ?? null)) corps.icu_rpe = apres.icu_rpe ?? null;
  return corps;
}

// Noms des champs envoyés que la réponse d'Intervals.icu ne contient pas : l'écran le dit au lieu d'annoncer un succès.
const LIBELLES = {
  start_date_local: "la date ou l'heure", type: 'le sport', name: 'le titre', description: 'le commentaire ou les exercices',
  moving_time: 'la durée', distance: 'la distance', icu_rpe: "l'effort",
};
export function champsNonGardes(corps, brut) {
  const nombre = (v) => Math.round(Number(v ?? 0));
  return Object.keys(LIBELLES).filter((c) => c in corps && (typeof corps[c] === 'string'
    ? String(brut?.[c] ?? '').trim() !== corps[c].trim() : nombre(brut?.[c]) !== nombre(corps[c]))).map((c) => LIBELLES[c]);
}

// --- L'activité faite remplace la séance prévue (F-32, D-82) ---

// En dessous de cette part de la durée prévue, une activité du même sport n'est pas la séance (ex. trajet à vélo).
const PART_MINI = 1 / 3;

// Écart entre une séance prévue et une activité, en minutes ; la durée compte plus que l'heure, qui change souvent.
function ecart(p, a) {
  const minutes = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  const duree = p.duree_s && a.duree_s ? Math.abs(p.duree_s - a.duree_s) / 60 : 60;
  const heure = p.heure && a.heure ? Math.abs(minutes(p.heure) - minutes(a.heure)) / 10 : 0;
  return duree + heure;
}

// Séances prévues faites : Map id de la séance prévue -> activité. D'abord le lien donné par Intervals.icu
// (paired_event_id) ; il manque pour certaines activités : sinon même jour et même sport, une activité par séance,
// la plus proche d'abord. La course objectif et le repos gardent leur place.
export function rapprocher(prevues, activites) {
  const faites = new Map();
  const seances = prevues.filter((p) => !p.objectif && p.sport !== 'REPOS');
  for (const p of seances) {
    const liee = activites.find((a) => a.seance_prevue_id === p.id);
    if (liee) faites.set(p.id, liee);
  }
  const prises = new Set();
  const paires = seances.filter((p) => !faites.has(p.id)).flatMap((p) => activites
    .filter((a) => !a.seance_prevue_id && a.date === p.date && a.sport === p.sport
      && !(p.duree_s && a.duree_s && a.duree_s < p.duree_s * PART_MINI))
    .map((a) => ({ p, a, ecart: ecart(p, a) }))).sort((x, y) => x.ecart - y.ecart);
  for (const { p, a } of paires) {
    if (faites.has(p.id) || prises.has(a)) continue;
    faites.set(p.id, a);
    prises.add(a);
  }
  return faites;
}
