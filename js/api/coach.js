// Lot LCO Coach (F-140 à F-146, D-52). Endpoints vérifiés dans la spécification OpenAPI (https://intervals.icu/api/v1/docs) :
//   GET /api/v1/athletes                                   -> AthleteWithTags[] (athlètes suivis ou coachés, moi compris)
//   GET /api/v1/athlete/{id}/wellness   (oldest, newest, fields)            -> Wellness[] (ctl, atl)
//   GET /api/v1/athlete/{id}/activities (oldest, newest, fields)            -> Activity[] (icu_training_load, paired_event_id)
//   GET /api/v1/athlete/{id}/events     (oldest, newest, category, fields)  -> Event[] (icu_training_load, load_target,
//                                                                              created_by_id, external_id)
// Ma clé API sert pour les données de l'athlète : il doit me désigner comme coach et autoriser l'accès API aux coachs.

import { requeteAuthentifiee } from './client.js';
import { lireCache, ecrireCache } from '../cache/stockage.js';
import { lireAthlete } from './athlete.js';
import { convertirForme } from './wellness.js';
import { CHAMPS_EVENEMENTS, convertirSeancePrevue, estAffichable, cheminAthlete } from './evenements.js';
import { athletesCoaches, estSeanceDuCoach } from '../logique/coach.js';
import { ajouterJours, lundiDe } from '../logique/dates.js';

// Données en cache : { donnees, charge_le } ou null.
async function enCache(cle) {
  const c = await lireCache(cle);
  return c ? { donnees: c.donnees, charge_le: c.charge_le } : null;
}

async function memoriser(cle, donnees) {
  await ecrireCache(cle, donnees);
  return enCache(cle);
}

// --- F-140 : athlètes que je coache ---

export const lireAthletesEnCache = () => enCache('coach:athletes');

export async function rafraichirAthletes() {
  const moi = await lireAthlete();
  const liste = athletesCoaches(await requeteAuthentifiee('/athletes'), moi.id);
  return memoriser('coach:athletes', liste);
}

// --- F-141 à F-144 : tableau de l'écran Coach pour un athlète ---

const cleTableau = (athleteId) => `coach:tableau:${athleteId}`;
export const lireTableauEnCache = (athleteId) => enCache(cleTableau(athleteId));

// Forme sur 6 semaines, charges réalisées des 4 semaines passées et séances prévues jusqu'à la fin de la semaine suivante.
export async function rafraichirTableau(athleteId, jour) {
  const base = cheminAthlete(athleteId);
  const lundi = lundiDe(jour);
  const [wellness, activites, evenements] = await Promise.all([
    requeteAuthentifiee(`${base}/wellness`, { oldest: ajouterJours(jour, -42), newest: jour, fields: 'id,ctl,atl' }),
    requeteAuthentifiee(`${base}/activities`, {
      oldest: ajouterJours(lundi, -28), newest: `${jour}T23:59:59`, fields: 'id,start_date_local,icu_training_load',
    }),
    requeteAuthentifiee(`${base}/events`, {
      oldest: jour, newest: ajouterJours(lundi, 13), category: 'WORKOUT,NOTE,RACE_A',
      fields: [...CHAMPS_EVENEMENTS, 'icu_training_load', 'load_target'].join(','),
    }),
  ]);
  const donnees = {
    formes: (wellness ?? []).map(convertirForme),
    realisees: (activites ?? []).map((a) => ({ date: (a.start_date_local ?? '').slice(0, 10), charge: a.icu_training_load ?? 0 })),
    prevues: (evenements ?? []).filter(estAffichable).map((b) => ({
      ...convertirSeancePrevue(b), charge: b.icu_training_load ?? b.load_target ?? null,
    })),
    jour,
  };
  return memoriser(cleTableau(athleteId), donnees);
}

// --- F-145, F-146 : écran Entraîneur (côté athlète, avec sa propre clé) ---

export const lireEntraineurEnCache = () => enCache('entraineur');

// Séances de mon coach sur 14 jours passés et 14 jours à venir, et identifiants des séances faites (paired_event_id).
export async function rafraichirEntraineur(jour) {
  const moi = await lireAthlete();
  const [evenements, activites] = await Promise.all([
    requeteAuthentifiee('/athlete/0/events', {
      oldest: ajouterJours(jour, -14), newest: ajouterJours(jour, 14), category: 'WORKOUT,NOTE',
      fields: [...CHAMPS_EVENEMENTS, 'created_by_id', 'external_id'].join(','),
    }),
    requeteAuthentifiee('/athlete/0/activities', { oldest: ajouterJours(jour, -14), newest: `${jour}T23:59:59`, fields: 'id,paired_event_id' }),
  ]);
  const donnees = {
    seances: (evenements ?? []).filter((b) => estAffichable(b) && estSeanceDuCoach(b, moi.id)).map(convertirSeancePrevue),
    faites: (activites ?? []).map((a) => a.paired_event_id).filter(Boolean).map(String),
    jour,
  };
  return memoriser('entraineur', donnees);
}
