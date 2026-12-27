// Séances prévues (événements du calendrier Intervals.icu) : lecture (F-20, F-25, F-30) et écriture (F-40 à F-46).
// Endpoints vérifiés dans la spécification OpenAPI (https://intervals.icu/api/v1/docs) :
//   GET    /api/v1/athlete/{id}/events{format}       (format vide = JSON ; oldest, newest inclus, category, fields) -> Event[]
//   GET    /api/v1/athlete/{id}/events/{eventId}                                                                -> Event
//   POST   /api/v1/athlete/{id}/events               (upsertOnUid obligatoire ; corps EventEx)                   -> Event
//   PUT    /api/v1/athlete/{id}/events/{eventId}     (corps EventEx)                                             -> Event
//   DELETE /api/v1/athlete/{id}/events/{eventId}
// La séance structurée part dans "description", au format natif Intervals.icu (voir logique/seance.js).

import { requeteAuthentifiee } from './client.js';
import { supprimerCachePrefixe } from '../cache/stockage.js';
import { sportDepuisType, sport } from '../logique/sports.js';
import { contenuVersTexte, texteVersContenu, sportVersType, dureeTotaleBlocs } from '../logique/seance.js';
import { estSeanceExercices } from '../logique/renforcement.js';
import { externalIdCoach } from '../logique/coach.js';

export const CHAMPS_EVENEMENTS = [
  'id', 'start_date_local', 'category', 'type', 'name', 'description', 'moving_time', 'time_target', 'distance', 'distance_target',
];

const ou = (v) => (v === undefined ? null : v);

// Heure d'une séance dans start_date_local ("AAAA-MM-JJThh:mm:ss") ; minuit = sans heure (F-40, F-81).
const heureDe = (debut) => {
  const h = String(debut ?? '').slice(11, 16);
  return h && h !== '00:00' ? h : null;
};
const debutLocal = (date, heure) => `${date}T${heure ?? '00:00'}:00`;

// Une note est une séance de repos si son titre commence par "Repos" (F-46) ; les autres notes ne sont pas affichées.
// La course objectif (RACE_A) est affichée dans l'agenda et sur l'accueil (F-80).
const estRepos = (brut) => brut.category === 'NOTE' && /^repos/i.test(brut.name ?? '');
export function estAffichable(brut) {
  return brut.category === 'WORKOUT' || brut.category === 'RACE_A' || estRepos(brut);
}

// Event (Intervals.icu) -> objet interne SeancePrevue (9.2) ; les blocs sont relus si le texte vient de l'appli.
export function convertirSeancePrevue(brut) {
  const code = estRepos(brut) ? 'REPOS' : sportDepuisType(brut.type);
  if (brut.category === 'RACE_A') {
    return {
      id: String(brut.id), date: (brut.start_date_local ?? '').slice(0, 10), heure: heureDe(brut.start_date_local), sport: code, titre: brut.name || 'Objectif',
      duree_s: null, distance_m: null, description: null, blocs: null, objectif: true,
    };
  }
  // F-137 : les consignes écrites après les étapes sont rendues à part, dans description.
  const { blocs, description } = code === 'REPOS' ? { blocs: null, description: brut.description || null } : texteVersContenu(brut.description);
  return {
    id: String(brut.id),
    date: (brut.start_date_local ?? '').slice(0, 10),
    heure: heureDe(brut.start_date_local),
    sport: code,
    titre: brut.name || sport(code).libelle,
    // F-160 : sans durée rendue par Intervals.icu, durée estimée des exercices.
    duree_s: ou((brut.moving_time ?? brut.time_target) || (estSeanceExercices({ blocs }) ? dureeTotaleBlocs(blocs) : brut.moving_time ?? brut.time_target)),
    distance_m: ou(brut.distance ?? brut.distance_target),
    description,
    blocs,
  };
}

// Séance de l'appli -> corps EventEx pour la création ou la modification (F-40, F-42, F-46).
// Séance structurée : le texte de séance est envoyé, suivi des consignes (F-137) ; Intervals.icu en déduit la durée.
export function versEvenement(s) {
  const base = { start_date_local: debutLocal(s.date, s.heure) };
  if (s.sport === 'REPOS') return { category: 'NOTE', ...base, name: s.titre || 'Repos', description: s.description ?? '' };
  const corps = { category: 'WORKOUT', ...base, type: sportVersType(s.sport), name: s.titre };
  if (s.blocs?.length) {
    corps.description = contenuVersTexte(s);
    if (estSeanceExercices(s)) corps.moving_time = dureeTotaleBlocs(s.blocs); // F-160 : pas d'étapes, durée envoyée
    return corps;
  }
  corps.description = s.description ?? '';
  if (s.duree_s) corps.moving_time = s.duree_s;
  if (s.distance_m) corps.distance = s.distance_m;
  return corps;
}

// Corps d'une modification (F-43) : une durée ou une distance effacée part à null, sinon Intervals.icu garderait l'ancienne.
export function corpsModification(s) {
  const corps = versEvenement(s);
  if (s.sport === 'REPOS' || s.blocs?.length) return corps;
  return { ...corps, moving_time: s.duree_s || null, distance: s.distance_m || null };
}

// Début du chemin : mon calendrier ("0" = propriétaire de la clé) ou celui d'un athlète que je coache (F-144, D-52).
// athleteId est vérifié par l'écran (idAthleteValide) et encodé ici.
export function cheminAthlete(athleteId = null) {
  return `/athlete/${athleteId ? encodeURIComponent(athleteId) : '0'}`;
}

// Corps de création (F-40) ; une séance créée pour un athlète porte l'étiquette coach- (F-144).
export function corpsCreation(s, athleteId = null, hasard = Math.random) {
  const corps = versEvenement(s);
  return athleteId ? { ...corps, external_id: externalIdCoach(s.date, hasard) } : corps;
}

// Séances prévues et repos entre deux jours inclus.
export async function chargerSeancesPrevues(debut, fin) {
  const bruts = await requeteAuthentifiee('/athlete/0/events', {
    oldest: debut, newest: fin, category: 'WORKOUT,NOTE,RACE_A', fields: CHAMPS_EVENEMENTS.join(','),
  });
  return bruts.filter(estAffichable).map(convertirSeancePrevue);
}

// Après une écriture, le tableau de bord et l'agenda doivent être rechargés.
async function invaliderCaches() {
  await supprimerCachePrefixe('tableau');
  await supprimerCachePrefixe('agenda:');
  await supprimerCachePrefixe('coach:'); // écran Coach (F-144)
  await supprimerCachePrefixe('entraineur');
}

// athleteId (facultatif, F-144) : calendrier d'un athlète que je coache ; sinon le mien.
const chemin = (id, athleteId = null) => `${cheminAthlete(athleteId)}/events/${encodeURIComponent(id)}`;

// Une séance prévue (F-43, F-45).
export async function lireSeance(id, athleteId = null) {
  return convertirSeancePrevue(await requeteAuthentifiee(chemin(id, athleteId)));
}

// Création (F-40, F-46, F-144) ; renvoie la séance créée.
export async function creerSeance(s, athleteId = null) {
  const brut = await requeteAuthentifiee(`${cheminAthlete(athleteId)}/events`, { upsertOnUid: 'false' }, { methode: 'POST', corps: corpsCreation(s, athleteId) });
  await invaliderCaches();
  return convertirSeancePrevue(brut);
}

// Modification (F-43).
export async function modifierSeance(id, s, athleteId = null) {
  const brut = await requeteAuthentifiee(chemin(id, athleteId), null, { methode: 'PUT', corps: corpsModification(s) });
  await invaliderCaches();
  return convertirSeancePrevue(brut);
}

// Déplacement vers une autre date (F-44) : seule la date est envoyée.
// Corps du déplacement : la nouvelle date, à la même heure (F-44).
export function corpsDeplacement(date, heure) {
  return { start_date_local: debutLocal(date, heure) };
}

export async function deplacerSeance(id, date, heure = null, athleteId = null) {
  const brut = await requeteAuthentifiee(chemin(id, athleteId), null, { methode: 'PUT', corps: corpsDeplacement(date, heure) });
  await invaliderCaches();
  return convertirSeancePrevue(brut);
}

// Suppression (F-43).
export async function supprimerSeance(id, athleteId = null) {
  await requeteAuthentifiee(chemin(id, athleteId), null, { methode: 'DELETE' });
  await invaliderCaches();
}
