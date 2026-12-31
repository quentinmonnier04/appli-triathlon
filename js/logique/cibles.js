// Cible concrète d'une zone, selon le sport (F-176, D-86) : allure en course et en natation, watts et cadence à vélo, bpm en
// plus quand le bloc se suit à la FC. Fonctions pures. r : réglages du sport (api/profil.js) ; bornes des zones : F-54.

import { allureTexte } from './allures.js';

export const CADENCE_MIN = 30;
export const CADENCE_MAX = 150;

// Cadence d'une étape de vélo saisie en tr/min : null si vide, NaN si illisible ou hors bornes.
export function lireCadence(texte) {
  const m = String(texte ?? '').trim().match(/^(\d{2,3})(?:\s*(?:tr\/min|rpm))?$/i);
  if (!String(texte ?? '').trim()) return null;
  return m && cadenceValide(Number(m[1])) ? Number(m[1]) : NaN;
}
export const cadenceValide = (c) => c === null || c === undefined || (Number.isInteger(c) && c >= CADENCE_MIN && c <= CADENCE_MAX);

// Bornes d'une zone -> texte. bas ou haut absent : zone ouverte de ce côté.
const entre = (bas, haut, unite) => (!bas ? `moins de ${haut} ${unite}` : !haut ? `plus de ${bas} ${unite}` : `${bas} à ${haut} ${unite}`);
const zoneConnue = (zone, bornes) => zone >= 1 && bornes?.length >= zone;
const fini = (pct) => pct < 999; // 999 = sans limite

function watts(zone, r) {
  const b = r?.zones_puissance;
  if (!(r?.ftp_w > 0) || !zoneConnue(zone, b)) return '';
  const w = (pct) => Math.round((r.ftp_w * pct) / 100);
  return entre(zone > 1 && w(b[zone - 2]), fini(b[zone - 1]) && w(b[zone - 1]), 'W');
}

function bpm(zone, r) {
  const b = r?.zones_fc;
  if (!zoneConnue(zone, b)) return '';
  return entre(zone > 1 && b[zone - 2] + 1, zone === 1 ? b[0] + 1 : b[zone - 1], 'bpm');
}

// Vitesse : min/km, min/100 m en natation, km/h à vélo.
function vitesse(zone, r, sportCode) {
  const b = r?.zones_allure;
  if (!(r?.allure_seuil_ms > 0) || !zoneConnue(zone, b)) return '';
  const ms = (pct) => (r.allure_seuil_ms * pct) / 100;
  const lente = zone > 1 && b[zone - 2];
  const rapide = fini(b[zone - 1]) && b[zone - 1];
  if (sportCode === 'VELO') return entre(lente && Math.round(ms(lente) * 3.6), rapide && Math.round(ms(rapide) * 3.6), 'km/h');
  const [metres, unite] = sportCode === 'NATATION' ? [100, '/100 m'] : [1000, '/km'];
  const allure = (pct) => allureTexte(metres / ms(pct));
  if (!lente) return `plus lent que ${allure(rapide)} ${unite}`;
  if (!rapide) return `plus rapide que ${allure(lente)} ${unite}`;
  return `${allure(rapide)} à ${allure(lente)} ${unite}`;
}

// Cible d'une zone (1 à 5) : la mesure du sport d'abord, puis celle que suit la montre si elle est différente. '' si rien
// n'est connu. "4:10 à 4:25 /km", "188 à 225 W, 141 à 150 bpm".
export function cibleZone(zone, cible, sportCode, r) {
  if (!zone) return '';
  const mesures = { PACE: vitesse(zone, r, sportCode), POWER: watts(zone, r), HR: bpm(zone, r) };
  const duSport = { CAP: 'PACE', NATATION: 'PACE', VELO: 'POWER' }[sportCode];
  return [...new Set([duSport, cible])].map((m) => mesures[m]).filter(Boolean).join(', ');
}

// Graduations de l'axe vertical du graphique (F-176, D-87) : limite haute de chaque zone, de Z1 à Z5, dans la mesure du sport
// (min/km, min/100 m, W). "" pour une zone sans limite ; null si le profil ne permet pas de graduer.
export function graduationsZones(sportCode, r) {
  const bornes = sportCode === 'VELO' ? r?.zones_puissance : r?.zones_allure;
  const seuil = sportCode === 'VELO' ? r?.ftp_w : r?.allure_seuil_ms;
  const unite = { CAP: 'min/km', NATATION: 'min/100 m', VELO: 'W' }[sportCode];
  if (!unite || !(seuil > 0) || !(bornes?.length >= 5)) return null;
  const metres = sportCode === 'NATATION' ? 100 : 1000;
  const valeur = (pct) => (sportCode === 'VELO' ? String(Math.round((seuil * pct) / 100)) : allureTexte((metres * 100) / (seuil * pct)));
  return { unite, valeurs: bornes.slice(0, 5).map((pct) => (fini(pct) ? valeur(pct) : '')) };
}

// Hauteur (0 à 1) d'une allure exacte de course sur cet axe, où chaque zone occupe un cinquième ; null sans allure seuil.
export function niveauAllure(allure_s, r) {
  const b = r?.zones_allure;
  if (!allure_s || !(r?.allure_seuil_ms > 0) || !(b?.length >= 5)) return null;
  const pct = 100000 / allure_s / r.allure_seuil_ms;
  const i = b.slice(0, 5).findIndex((haut) => pct <= haut);
  if (i === -1) return 1;
  const bas = i ? b[i - 1] : b[0] * 0.75;
  const haut = fini(b[i]) ? b[i] : bas * 1.15;
  return Math.min(1, (i + Math.max(0.15, (pct - bas) / (haut - bas))) / 5);
}

// Seuil qui manque dans le profil pour chiffrer les zones d'un sport, ou null.
export function seuilManquant(sportCode, r) {
  if (sportCode === 'VELO') return r?.ftp_w > 0 ? null : 'ta FTP';
  if (r?.allure_seuil_ms > 0) return null;
  return { CAP: 'ton allure seuil de course', NATATION: 'ta CSS' }[sportCode] ?? null;
}
