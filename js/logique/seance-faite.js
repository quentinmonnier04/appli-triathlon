// Séance déjà faite, saisie à la main (F-165, D-65). Fonctions pures.
// La description de l'activité contient les exercices (texte de logique/renforcement.js) puis, après une ligne vide,
// le commentaire libre (F-61). Les deux sont séparés à la lecture : modifier le commentaire garde les exercices.

import { blocExercicesVersTexte, texteVersBlocExercices, estSeanceExercices } from './renforcement.js';
import { dureeTotaleBlocs, sportVersType } from './seance.js';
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
  const manquants = ['description', 'icu_rpe', 'paired_event_id']
    .filter((c) => corps[c] && String(brut?.[c] ?? '').trim() !== String(corps[c]).trim());
  return manquants.length ? Object.fromEntries(manquants.map((c) => [c, corps[c]])) : null;
}

// Séances prévues, avec faite = true pour celles auxquelles une activité est rattachée.
export function marquerFaites(prevues, activites) {
  const faites = new Set(activites.map((a) => a.seance_prevue_id).filter(Boolean));
  return prevues.map((p) => (faites.has(p.id) ? { ...p, faite: true } : p));
}
