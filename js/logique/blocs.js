// Préparation par blocs (F-83, F-84, F-88) : chaque bloc a sa grille de la semaine ; le volume continue de
// monter de bloc en bloc (conception 2026-11-24, section 5.3). Fonctions pures.
// Les pourcentages sont ceux du volume de la grille du bloc 1 (100 % = la grille du bloc 1 telle quelle).

import { lundiDe, ajouterJours } from './dates.js';
import { volumeSemaine_s, seancesDeLaSemaine, lundisDuPlan, debutEffectif, lundiSuivant, surchargerSeance } from './plan.js';
import {
  BLOC_PAR_DEFAUT, PROGRESSIONS, TEMPS_MAX_MIN, ajusterGrille, ciblesSemaine, estManuel, multiplier, semainesTravail, sommeTemps, volumesParSport,
} from './progression.js';

// Séances de la grille d'un bloc, dans l'ordre des emplacements, avec le jour et l'heure de l'emplacement ;
// un emplacement dont la séance n'existe plus (supprimée sur le site) est ignoré (revue 1).
// "emplacement" : rang de l'emplacement dans le bloc (pour le modifier depuis la grille).
export function grilleDuBloc(bloc, seances) {
  const parId = new Map(seances.map((s) => [String(s.id), s]));
  return (bloc.emplacements ?? [])
    .map((e, emplacement) => ({ e, emplacement }))
    .filter(({ e }) => parId.has(String(e.seanceId)))
    .map(({ e, emplacement }) => ({ ...parId.get(String(e.seanceId)), jour: e.jour, heure: e.heure ?? null, emplacement, ...(e.semaines ? { semaines: e.semaines } : {}) }));
}

// Grille d'une semaine réelle (F-136) : une séance peut y avoir son propre jour et sa propre heure (emplacement.semaines,
// { lundi: { jour, heure } }), ou en être retirée ({ retiree: true }). Les autres semaines gardent la semaine type.
export function grilleDeLaSemaine(grille, lundi) {
  return grille.map((s) => (s.semaines?.[lundi] ? { ...s, ...s.semaines[lundi] } : s)).filter((s) => !s.retiree);
}

// Index des blocs dont la grille n'a aucun volume (vide, repos seuls, séances sans durée) : le plan ne peut
// pas les mettre à l'échelle (revue 2).
export function blocsVides(blocs, seances, allures = {}) {
  return blocs.map((b, i) => (volumeSemaine_s(grilleDuBloc(b, seances), allures) > 0 ? null : i)).filter((i) => i !== null);
}

// Semaines du plan : [{ numero, type, bloc, pct, cibles, pctSeances | niveau }], pct par rapport à la semaine 1 du plan.
// - bloc réglé à la main (D-59) : temps voulu par sport de chaque semaine de travail, puis ses semaines de coupure à
//   "coupure_pct" % de la dernière semaine de travail ;
// - bloc enregistré avant D-59 : ancien calcul automatique, +hausse points par semaine, plafonnés ; dernière semaine en
//   coupure, sauf pour le dernier bloc (ou selon bloc.coupure quand il est fixé, cas de la migration) ; il repart du
//   niveau de la dernière semaine de travail du bloc d'avant ;
// - affûtage : grille du dernier bloc, niveaux appliqués à la dernière semaine de travail ;
// - dernière semaine : semaine de course.
// cibles : temps (s) par sport, si parSport (volumes des grilles par sport) est donné. pctSeances : pourcentage à
// appliquer à la grille (ancien calcul). niveau : pourcentage à appliquer aux séances de la dernière semaine de travail.
export function coefficientsBlocs(blocs, volumes_s, reglages, parSport = null) {
  const sports = (i) => parSport?.[i] ?? {};
  const base = blocs.length && estManuel(blocs[0]) ? sommeTemps(ciblesSemaine(blocs[0], sports(0), 0)) : volumes_s[0];
  const enPct = (s) => (base > 0 ? Math.round((s / base) * 100) : 0);
  const pctMax = reglages.plafond_h && base > 0 ? Math.round(((reglages.plafond_h * 3600) / base) * 100) : Infinity;
  const dernier = blocs.length - 1;
  const semaines = [];
  const ancienne = (type, i, pct) => {
    const pctSeances = volumes_s[i] > 0 ? (pct * base) / volumes_s[i] : 100;
    semaines.push({ type, bloc: i, pct, cibles: multiplier(sports(i), pctSeances), pctSeances });
  };
  let depart = 100;
  let derniereHausse = 100;
  let ciblesTravail = {};
  blocs.forEach((bloc, i) => {
    if (estManuel(bloc)) {
      const travail = semainesTravail(bloc);
      for (let j = 0; j < travail; j += 1) {
        ciblesTravail = ciblesSemaine(bloc, sports(i), j);
        derniereHausse = enPct(sommeTemps(ciblesTravail));
        semaines.push({ type: 'HAUSSE', bloc: i, pct: derniereHausse, cibles: ciblesTravail });
      }
      for (let j = travail; j < bloc.semaines; j += 1) {
        semaines.push({ type: 'COUPURE', bloc: i, pct: Math.round((derniereHausse * bloc.coupure_pct) / 100), cibles: multiplier(ciblesTravail, bloc.coupure_pct), niveau: bloc.coupure_pct });
      }
      depart = derniereHausse;
      return;
    }
    const avecCoupure = bloc.coupure ?? i < dernier;
    for (let j = 0; j < bloc.semaines; j += 1) {
      if (avecCoupure && j === bloc.semaines - 1 && semaines.length) {
        ancienne('COUPURE', i, Math.round((semaines.at(-1).pct * reglages.coupure) / 100));
      } else {
        derniereHausse = Math.min(depart + j * reglages.hausse, pctMax);
        ancienne('HAUSSE', i, derniereHausse);
      }
    }
    depart = derniereHausse;
  });
  for (const niveau of reglages.affutage ?? []) {
    const pct = Math.round((derniereHausse * niveau) / 100);
    if (blocs.length && estManuel(blocs[dernier])) semaines.push({ type: 'AFFUTAGE', bloc: dernier, pct, cibles: multiplier(ciblesTravail, niveau), niveau });
    else ancienne('AFFUTAGE', dernier, pct);
  }
  if (semaines.length && !reglages.sansCourse) semaines.at(-1).type = 'COURSE'; // F-164
  return semaines.map((s, i) => ({ numero: i + 1, ...s }));
}

// Lundi de la première semaine d'un plan de "nbSemaines" semaines finissant par la semaine de la course.
export function debutDesBlocs(dateCourse, nbSemaines) {
  return ajouterJours(lundiDe(dateCourse), -7 * (nbSemaines - 1));
}

const NOMS_AFFUTAGE = { AFFUTAGE: 'Affûtage', COURSE: 'Course' };

// Semaines du plan avec leur grille adaptée au temps voulu, avant de placer les séances dans la semaine réelle :
// [{ numero, type, pct, bloc, nomBloc, lundi, grille, pctGrille }] ; pctGrille : pourcentage encore à appliquer.
export function grillesDuPlan({ seances, blocs, reglages, dateCourse, allures = {} }) {
  const grilles = blocs.map((b) => grilleDuBloc(b, seances));
  const volumes = grilles.map((g) => volumeSemaine_s(g, allures));
  const coefficients = coefficientsBlocs(blocs, volumes, reglages, grilles.map((g) => volumesParSport(g, allures)));
  const debut = debutDesBlocs(dateCourse, coefficients.length);
  let travail = []; // séances de la dernière semaine de travail (coupure et affûtage d'un bloc réglé à la main)
  return coefficients.map(({ pctSeances, niveau, cibles, ...c }, i) => {
    const lundi = ajouterJours(debut, 7 * i);
    let grille = grilles[c.bloc];
    if (niveau !== undefined) grille = travail.map((s) => surchargerSeance(s, niveau));
    else if (pctSeances === undefined) {
      grille = ajusterGrille(grille, cibles, blocs[c.bloc].progression, allures);
      travail = grille;
    }
    const nomBloc = c.type === 'HAUSSE' || c.type === 'COUPURE' ? blocs[c.bloc].nom : NOMS_AFFUTAGE[c.type];
    return { ...c, nomBloc, lundi, grille, pctGrille: pctSeances ?? 100 };
  });
}

// Premier jour sans séance du plan : le jour de la course, ou le lendemain de la fin d'un programme (F-164).
export const limiteDuPlan = (reglages, dateCourse) => (reglages.sansCourse ? ajouterJours(dateCourse, 1) : dateCourse);

// Plan complet : [{ numero, type, pct, bloc, nomBloc, lundi, seances, volume_s }], calé à rebours depuis la
// course (conception 5.4). Les blocs doivent avoir un volume (voir blocsVides).
export function genererPlanBlocs({ seances, blocs, reglages, dateCourse, allures = {}, objectifId }) {
  const limite = limiteDuPlan(reglages, dateCourse);
  return grillesDuPlan({ seances, blocs, reglages, dateCourse, allures }).map(({ grille, pctGrille, ...c }) => {
    const liste = seancesDeLaSemaine(grilleDeLaSemaine(grille, c.lundi), c.lundi, pctGrille, c.numero, limite, objectifId);
    return { ...c, seances: liste, volume_s: volumeSemaine_s(liste, allures) };
  });
}

// Vue du plan entier (F-84, D-59), même incomplet (bloc sans séance, pas encore d'objectif : lundis à null) :
// { semaines: [{ numero, type, bloc, lundi, cibles, total_s }],
//   blocs: [{ nom, manuel, travail, coupures, debut, fin, premiere_s, derniere_s }] }.
// travail et coupures : nombre de semaines ; premiere_s et derniere_s : temps des semaines de travail 1 et dernière.
export function vueDuPlan({ seances, blocs, reglages, dateCourse = null, allures = {} }) {
  const grilles = blocs.map((b) => grilleDuBloc(b, seances));
  const coefficients = coefficientsBlocs(blocs, grilles.map((g) => volumeSemaine_s(g, allures)), reglages, grilles.map((g) => volumesParSport(g, allures)));
  const debut = dateCourse && coefficients.length ? debutDesBlocs(dateCourse, coefficients.length) : null;
  const semaines = coefficients.map(({ numero, type, bloc, cibles }, i) => ({
    numero, type, bloc, cibles, total_s: sommeTemps(cibles), lundi: debut ? ajouterJours(debut, 7 * i) : null,
  }));
  let rang = 0;
  const resume = blocs.map((b) => {
    const siennes = semaines.slice(rang, rang + b.semaines);
    rang += b.semaines;
    const travail = siennes.filter((s) => s.type !== 'COUPURE');
    return {
      nom: b.nom,
      manuel: estManuel(b),
      travail: travail.length,
      coupures: siennes.length - travail.length,
      debut: siennes[0]?.lundi ?? null,
      fin: siennes.at(-1)?.lundi ? ajouterJours(siennes.at(-1).lundi, 6) : null,
      premiere_s: travail[0]?.total_s ?? 0,
      derniere_s: travail.at(-1)?.total_s ?? 0,
      cibles: travail.map((s) => s.cibles),
    };
  });
  return { semaines, blocs: resume };
}

// --- Édition des blocs (F-88) : chaque fonction renvoie une nouvelle liste, l'entrée n'est pas modifiée ---

const copier = (blocs) => structuredClone(blocs);

export function ajouterBloc(blocs, nom) {
  return [...copier(blocs), { nom, ...BLOC_PAR_DEFAUT, temps: {}, emplacements: [] }];
}

// Copie placée juste après, mêmes séances : point de départ du bloc suivant (conception 5.2). La coupure forcée
// par la migration n'est pas recopiée.
export function dupliquerBloc(blocs, index) {
  const resultat = copier(blocs);
  const { coupure, ...modele } = structuredClone(blocs[index]);
  const emplacements = (modele.emplacements ?? []).map(({ semaines, ...e }) => e); // semaines réelles du bloc d'origine (F-136)
  resultat.splice(index + 1, 0, { ...modele, nom: `${modele.nom} (copie)`, emplacements });
  return resultat;
}

export function supprimerBloc(blocs, index) {
  return copier(blocs).filter((_, i) => i !== index);
}

export function modifierBloc(blocs, index, { nom, semaines }) {
  const resultat = copier(blocs);
  resultat[index] = { ...resultat[index], nom, semaines };
  return resultat;
}

// Réglages d'un bloc choisis à la main (D-59) : durée, coupure, temps par sport (minutes). Remplace l'ancien calcul
// automatique de ce bloc ; les autres blocs ne changent pas de réglage.
export function reglerBloc(blocs, index, { nom, travail, coupures, coupure_pct, progression, temps }) {
  const resultat = copier(blocs);
  resultat[index] = {
    nom, semaines: travail + coupures, coupures, coupure_pct, progression, temps: structuredClone(temps), emplacements: resultat[index].emplacements,
  };
  return resultat;
}

// Déplace un bloc dans l'ordre du plan (D-59) ; le plan se recale à rebours depuis la course.
export function deplacerBloc(blocs, de, vers) {
  const resultat = copier(blocs);
  const [bloc] = resultat.splice(de, 1);
  resultat.splice(vers, 0, bloc);
  return resultat;
}

export function ajouterEmplacement(blocs, index, emplacement) {
  const resultat = copier(blocs);
  resultat[index].emplacements.push({ seanceId: String(emplacement.seanceId), jour: emplacement.jour, heure: emplacement.heure ?? null });
  return resultat;
}

// Vaut pour toutes les semaines du bloc : les horaires propres à une semaine sont oubliés (F-136).
export function modifierEmplacement(blocs, index, n, { jour, heure }) {
  const resultat = copier(blocs);
  const { semaines, ...e } = resultat[index].emplacements[n];
  resultat[index].emplacements[n] = { ...e, jour, heure: heure ?? null };
  return resultat;
}

// Une seule semaine (F-136) : place = { jour, heure }, { retiree: true }, ou null pour revenir à la semaine type.
export function modifierSemaine(blocs, index, n, lundi, place) {
  const resultat = copier(blocs);
  const e = resultat[index].emplacements[n];
  const semaines = { ...e.semaines };
  const commeLeType = !place || (!place.retiree && place.jour === e.jour && (place.heure ?? null) === (e.heure ?? null));
  if (commeLeType) delete semaines[lundi];
  else semaines[lundi] = place.retiree ? { retiree: true } : { jour: place.jour, heure: place.heure ?? null };
  if (Object.keys(semaines).length) e.semaines = semaines;
  else delete e.semaines;
  return resultat;
}

export function retirerEmplacement(blocs, index, n) {
  const resultat = copier(blocs);
  resultat[index].emplacements.splice(n, 1);
  return resultat;
}

// Une séance supprimée de la bibliothèque disparaît de tous les blocs (conception 5.1).
export function retirerSeanceDesBlocs(blocs, seanceId) {
  return copier(blocs).map((b) => ({ ...b, emplacements: b.emplacements.filter((e) => String(e.seanceId) !== String(seanceId)) }));
}

// --- Variantes et séances retirées (D-27) ---

// Titre d'une variante : le titre tel quel s'il est libre, sinon "Titre (2)", "Titre (3)"... (premier numéro libre,
// sans tenir compte des majuscules ; un numéro déjà présent à la fin est remplacé, "Seuil (2)" donne "Seuil (3)").
export function titreVariante(titre, titresExistants) {
  const pris = new Set(titresExistants.map((t) => String(t ?? '').trim().toLowerCase()));
  const t = String(titre ?? '').trim();
  if (!pris.has(t.toLowerCase())) return t;
  const base = t.replace(/\s\(\d+\)$/, '');
  let n = 2;
  while (pris.has(`${base} (${n})`.toLowerCase())) n += 1;
  return `${base} (${n})`;
}

// Remplace une séance par sa variante : seulement dans la case n du bloc (n donné), ou dans toutes les cases du bloc
// qui l'utilisent (n = null). Les autres blocs ne changent pas.
export function remplacerSeance(blocs, index, n, ancienId, nouvelId) {
  const resultat = copier(blocs);
  resultat[index].emplacements = resultat[index].emplacements.map((e, i) => (
    String(e.seanceId) === String(ancienId) && (n === null || i === n) ? { ...e, seanceId: String(nouvelId) } : e));
  return resultat;
}

// Séances retirées de Mes séances (gardées pour les blocs) qu'aucun bloc n'utilise plus : elles peuvent être effacées.
export function retireesInutilisees(seances, blocs) {
  return seances.filter((s) => s.retiree && utilisationsSeance(blocs ?? [], s.id) === 0);
}

// Nombre de blocs qui utilisent la séance (une séance placée deux fois dans un bloc compte une fois).
export function utilisationsSeance(blocs, seanceId) {
  return blocs.filter((b) => (b.emplacements ?? []).some((e) => String(e.seanceId) === String(seanceId))).length;
}

// Écriture par position (revue finale I-2) : le bloc "index" doit toujours s'appeler "nom" et, si "n" est donné,
// son emplacement n doit toujours viser "seanceId" ; sinon la préparation a changé ailleurs (autre appareil).
export class ErreurPosition extends Error {
  constructor() {
    super("Ta préparation a changé sur un autre appareil. Recharge l'écran puis recommence.");
    this.type = 'CHANGEE';
  }
}
export function verifierPosition(blocs, index, nom, n = null, seanceId = null) {
  const bloc = blocs?.[index];
  if (!bloc || bloc.nom !== nom) throw new ErreurPosition();
  if (n !== null && String(bloc.emplacements?.[n]?.seanceId) !== String(seanceId)) throw new ErreurPosition();
}

// Contrôle des blocs (F-88) : { champ: message } ; vide si tout est correct.
export function validerBlocs(blocs) {
  if (!blocs.length) return { blocs: 'Ajoute au moins un bloc.' };
  const erreurs = {};
  blocs.forEach((b, i) => {
    const nom = String(b.nom ?? '').trim();
    if (!nom || nom.length > 40) erreurs[`blocs.${i}.nom`] = 'Nom du bloc : de 1 à 40 caractères.';
    if (!Number.isInteger(b.semaines) || b.semaines < 1 || b.semaines > 20) erreurs[`blocs.${i}.semaines`] = 'Durée du bloc : de 1 à 20 semaines.';
    if (estManuel(b)) { // D-59
      if (!Number.isInteger(b.coupures) || b.coupures < 0 || b.coupures > 3) erreurs[`blocs.${i}.coupures`] = 'Coupure : de 0 à 3 semaines.';
      else if (!(semainesTravail(b) >= 1)) erreurs[`blocs.${i}.semaines`] = 'Il faut au moins une semaine de travail.';
      if (!Number.isInteger(b.coupure_pct) || b.coupure_pct < 20 || b.coupure_pct > 100) erreurs[`blocs.${i}.coupure_pct`] = 'Volume en coupure : entre 20 et 100 %.';
      if (!PROGRESSIONS.includes(b.progression)) erreurs[`blocs.${i}.progression`] = "Choisis ce qui augmente : du volume, ou aussi de l'intensité.";
      if (!Object.values(b.temps).flat().every((m) => Number.isInteger(m) && m >= 0 && m <= TEMPS_MAX_MIN)) erreurs[`blocs.${i}.temps`] = 'Temps attendu comme 3h30 ou 45 min, 40 h au plus.';
    }
    const valide = (e) => Number.isInteger(e.jour) && e.jour >= 1 && e.jour <= 7
      && (e.heure === null || e.heure === undefined || /^([01]\d|2[0-3]):[0-5]\d$/.test(e.heure));
    if (!(b.emplacements ?? []).every(valide)) erreurs[`blocs.${i}.emplacements`] = 'Jour ou heure invalide dans le bloc.';
  });
  return erreurs;
}

// --- Migration de l'ancienne semaine type unique (F-88, conception 5.8) ---

// Semaine type et réglages de l'ancien format -> { reglages, blocs }, sans changer le plan en cours : autant de
// blocs que de cycles (semainesHausse + 1 semaines) entre la date de début de l'ancien plan et l'affûtage,
// le dernier prenant le reste ; un dernier cycle complet garde sa coupure (coupure: true). Sans objectif : un bloc.
export function migrerAncienFormat({ seances, reglagesAnciens, objectif, aujourdhui }) {
  const { hausse, coupure, affutage, plafond_h, semainesHausse } = reglagesAnciens;
  const emplacements = seances.map((s) => ({ seanceId: String(s.id), jour: s.jour, heure: s.heure ?? null }));
  const cycle = semainesHausse + 1;
  const bloc = (n, semaines) => ({ nom: `Bloc ${n}`, semaines, emplacements: structuredClone(emplacements) });
  let blocs = [bloc(1, cycle)];
  if (objectif) {
    const debut = debutEffectif(reglagesAnciens, objectif.id, lundiSuivant(aujourdhui));
    const nb = lundisDuPlan(debut, objectif.date).length;
    let reste = nb - Math.min(affutage.length, nb);
    blocs = [];
    while (reste > 0) {
      const semaines = Math.min(cycle, reste);
      blocs.push(bloc(blocs.length + 1, semaines));
      reste -= semaines;
    }
    if (!blocs.length) blocs.push(bloc(1, 1)); // plan plus court que l'affûtage
    else if (blocs.at(-1).semaines === cycle) blocs.at(-1).coupure = true;
  }
  return { reglages: { hausse, coupure, affutage: [...affutage], plafond_h }, blocs };
}
