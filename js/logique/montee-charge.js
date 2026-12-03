// Montée en charge du bloc (F-84, D-54) : semaines du bloc ouvert, volume et temps par zone de chaque semaine,
// et géométrie du graphique (barres empilées par zone + courbe du volume). Fonctions pures.

import { barresSeance } from './graphique-seance.js';

// Clés des zones affichées : Z1 à Z5 (une zone au-delà de 5 compte en Z5) et "sans" (séance simple, sans zone).
export const ZONES_CHARGE = ['Z1', 'Z2', 'Z3', 'Z4', 'Z5', 'sans'];

// Temps (s) passé dans chaque zone par une liste de séances ; les étapes en distance sont converties en durée
// avec l'allure seuil (ou l'allure par défaut, comme le graphique d'une séance).
export function tempsParZone(seances, allures = {}) {
  const total = Object.fromEntries(ZONES_CHARGE.map((z) => [z, 0]));
  for (const s of seances ?? []) {
    for (const b of barresSeance(s, allures).barres) {
      const cle = b.zone ? `Z${Math.min(Math.max(Math.round(b.zone), 1), 5)}` : 'sans';
      total[cle] += b.duree_s;
    }
  }
  return total;
}

// Semaines du bloc "indexBloc" tirées du plan (hausses et coupure, pas l'affûtage) :
// [{ rang (1, 2...), lundi, type, pct, volume_s, zones }]. Sans plan (pas d'objectif) : une seule semaine,
// la grille du bloc telle quelle (100 %), sans date.
export function semainesDuBloc({ plan = [], indexBloc, grille = [], allures = {} }) {
  const semaines = plan.filter((s) => s.bloc === indexBloc && (s.type === 'HAUSSE' || s.type === 'COUPURE'));
  if (!semaines.length) {
    const zones = tempsParZone(grille, allures);
    return [{ rang: 1, lundi: null, type: 'HAUSSE', pct: 100, volume_s: sommeZones(zones), zones }];
  }
  return semaines.map((s, i) => {
    const zones = tempsParZone(s.seances, allures);
    return { rang: i + 1, lundi: s.lundi, type: s.type, pct: s.pct, volume_s: sommeZones(zones), zones };
  });
}

function sommeZones(zones) {
  return ZONES_CHARGE.reduce((t, z) => t + zones[z], 0);
}

const arrondi = (v) => Math.round(v * 10) / 10;

// Géométrie du graphique dans un cadre largeur x hauteur (marge haute pour les étiquettes, basse pour les semaines) :
// { colonnes: [{ x, largeur, segments: [{ zone, y, hauteur }], point: { x, y } }], courbe: "x,y x,y ..." }.
// Hauteur des barres proportionnelle au volume de la semaine la plus chargée ; zones empilées de Z1 (en bas) à Z5,
// puis "sans" tout en haut.
export function geometrieMonteeCharge(semaines, { largeur = 320, hauteur = 160, haut = 22, bas = 20 } = {}) {
  const max = Math.max(...semaines.map((s) => s.volume_s), 1);
  const zoneUtile = hauteur - haut - bas;
  const pas = largeur / Math.max(semaines.length, 1);
  const largeurBarre = Math.min(pas * 0.56, 56);
  const colonnes = semaines.map((s, i) => {
    const x = arrondi(i * pas + (pas - largeurBarre) / 2);
    let y = hauteur - bas;
    const segments = [];
    for (const zone of ZONES_CHARGE) {
      const h = arrondi((s.zones[zone] / max) * zoneUtile);
      if (h <= 0) continue;
      y = arrondi(y - h);
      segments.push({ zone, y, hauteur: h });
    }
    return { x, largeur: arrondi(largeurBarre), segments, point: { x: arrondi(i * pas + pas / 2), y: arrondi(hauteur - bas - (s.volume_s / max) * zoneUtile) } };
  });
  return { colonnes, courbe: colonnes.map((c) => `${c.point.x},${c.point.y}`).join(' ') };
}
