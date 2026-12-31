// Séances structurées par blocs et texte de séance au format Intervals.icu (F-40 à F-42, ENF-24). Fonctions pures.
// Syntaxe vérifiée sur le forum officiel d'Intervals.icu (fils "Workout builder" 1163 et "distance based" 9973) :
//   - une étape commence par "- " ; le texte placé avant la durée devient le libellé de l'étape (ex. "- Récup 2m Z1") ;
//   - durées : 1h, 10m, 30s, 1m30s ("m" = minutes) ; distances : 1km, 400mtr ("mtr" = mètres) ;
//   - cibles : Z4 = zone de puissance, Z4 HR = zone de FC, Z4 Pace = zone d'allure ;
//   - cadence à vélo : après la cible, "- 10m 75% 90rpm" (guide officiel, sujet 123701 ; F-176) ;
//   - répétition : une ligne de titre finissant par "Nx" suivie des étapes, avec une ligne vide avant et après.

import { allureTexte, allureValide, zoneEtape } from './allures.js';
import { cadenceValide, cibleZone } from './cibles.js';
import { estBlocExercices, estSeanceExercices, blocExercicesVersTexte, texteVersBlocExercices, validerBlocExercices, dureeBlocExercices_s } from './renforcement.js';

// Types de bloc (F-41) et leur titre dans le texte.
export const TYPES_BLOC = [
  { code: 'ECHAUFFEMENT', libelle: 'Échauffement' },
  { code: 'REPETITIONS', libelle: 'Répétitions' },
  { code: 'CONTINU', libelle: 'Corps de séance' },
  { code: 'RETOUR_CALME', libelle: 'Retour au calme' },
];
const TITRES = { ECHAUFFEMENT: 'Échauffement', CONTINU: 'Corps de séance', RETOUR_CALME: 'Retour au calme' };

// Cibles possibles d'un bloc (D-13 : choix libre pour chaque bloc).
export const CIBLES = [
  { code: 'HR', libelle: 'FC' },
  { code: 'PACE', libelle: 'Allure' },
  { code: 'POWER', libelle: 'Puissance' },
];

// Cible proposée par défaut (D-13) : allure en course et natation, FC ailleurs.
export function cibleParDefaut(sportCode) {
  return sportCode === 'CAP' || sportCode === 'NATATION' ? 'PACE' : 'HR';
}

// Sport de l'appli -> type d'activité Intervals.icu (liste officielle de la spécification OpenAPI).
// ENCHAINEMENT -> Transition : type de l'objectif triathlon (F-80), relu en ENCHAINEMENT par logique/sports.js.
const TYPES_INTERVALS = { NATATION: 'Swim', VELO: 'Ride', CAP: 'Run', RENFO: 'WeightTraining', AUTRE: 'Other', ENCHAINEMENT: 'Transition' };
export function sportVersType(sportCode) {
  return TYPES_INTERVALS[sportCode] ?? 'Other';
}

// --- Écriture du texte ---

// 5400 -> "1h30m" ; 90 -> "1m30s".
export function dureeTexte(s) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.round(s % 60);
  return `${h ? `${h}h` : ''}${m ? `${m}m` : ''}${sec ? `${sec}s` : ''}` || '0s';
}

// 1000 -> "1km" ; 400 -> "400mtr" ; toujours en mètres pour la natation.
export function distanceTexte(m, sportCode) {
  if (sportCode !== 'NATATION' && m % 1000 === 0) return `${m / 1000}km`;
  return `${Math.round(m)}mtr`;
}

export function cibleTexte(zone, cible) {
  if (!zone) return '';
  return `Z${zone}${{ HR: ' HR', PACE: ' Pace', POWER: '' }[cible] ?? ''}`;
}

// Une étape : "- [libellé ]quantité[ cible]".
function etapeTexte(etape, cible, sportCode, libelle = '') {
  const quantite = etape.distance_m ? distanceTexte(etape.distance_m, sportCode) : dureeTexte(etape.duree_s ?? 0);
  const intensite = etape.allure_s ? `${allureTexte(etape.allure_s)}/km Pace` : cibleTexte(etape.zone, cible); // F-169
  const cadence = sportCode === 'VELO' && etape.cadence ? `${etape.cadence}rpm` : ''; // F-176
  return ['-', libelle, quantite, intensite, cadence].filter(Boolean).join(' ');
}

// Blocs -> texte de séance Intervals.icu (F-42) ; une ligne vide sépare les blocs.
export function blocsVersTexte(blocs, sportCode) {
  return blocs.map((b) => {
    if (estBlocExercices(b)) return blocExercicesVersTexte(b); // F-160
    // Une allure précise fait de tout le bloc un bloc d'allure : une montre ne suit qu'une sorte de cible par bloc.
    const cible = [b.etape, b.effort, b.recup].some((e) => e?.allure_s) ? 'PACE' : b.cible;
    if (b.type === 'REPETITIONS') {
      const lignes = [`Série ${b.repetitions}x`, etapeTexte(b.effort, cible, sportCode)];
      if (b.recup) lignes.push(etapeTexte(b.recup, cible, sportCode, 'Récup'));
      return lignes.join('\n');
    }
    return `${TITRES[b.type]}\n${etapeTexte(b.etape, cible, sportCode)}`;
  }).join('\n\n');
}

// --- Relecture du texte produit par l'appli (pour modifier une séance, F-43) ---

const CIBLE_SUFFIXE = { '': 'POWER', HR: 'HR', Pace: 'PACE' };

// "- [Récup ]quantité[ Zn[ HR|Pace] | m:ss/km Pace][ 90rpm]" -> { recup, etape, cible } ou null.
function lireEtape(ligne) {
  const m = ligne.match(/^- (Récup )?(\S+)(?: Z([1-5])(?: (HR|Pace))?| (\d{1,2}):([0-5]\d)\/km Pace)?(?: (\d{2,3})rpm)?$/);
  if (!m) return null;
  const quantite = m[2];
  let etape;
  const km = quantite.match(/^(\d+(?:\.\d+)?)km$/);
  const mtr = quantite.match(/^(\d+)mtr$/);
  const duree = quantite.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (km) etape = { distance_m: Math.round(Number(km[1]) * 1000) };
  else if (mtr) etape = { distance_m: Number(mtr[1]) };
  else if (duree && quantite) etape = { duree_s: Number(duree[1] ?? 0) * 3600 + Number(duree[2] ?? 0) * 60 + Number(duree[3] ?? 0) };
  else return null;
  etape.zone = m[3] ? Number(m[3]) : null;
  if (m[7]) etape.cadence = Number(m[7]);
  if (m[5]) {
    etape.allure_s = Number(m[5]) * 60 + Number(m[6]);
    return { recup: Boolean(m[1]), etape, cible: 'PACE' };
  }
  return { recup: Boolean(m[1]), etape, cible: m[3] ? CIBLE_SUFFIXE[m[4] ?? ''] : null };
}

// Texte -> blocs, uniquement pour un texte au format produit par blocsVersTexte ; sinon null.
export function texteVersBlocs(texte) {
  if (!texte || !texte.trim()) return null;
  const blocs = [];
  for (const section of texte.trim().split(/\n\s*\n/)) {
    const [titre, ...lignes] = section.split('\n').map((l) => l.trim());
    const exercices = texteVersBlocExercices([titre, ...lignes]); // F-160
    if (exercices) { blocs.push(exercices); continue; }
    const etapes = lignes.map(lireEtape);
    if (!etapes.length || etapes.includes(null)) return null;
    const cibles = [...new Set(etapes.map((e) => e.cible).filter(Boolean))];
    if (cibles.length > 1) return null;
    const cible = cibles[0] ?? 'HR';
    const serie = titre.match(/^Série (\d+)x$/);
    if (serie) {
      if (etapes.length > 2 || etapes[0].recup || (etapes[1] && !etapes[1].recup)) return null;
      blocs.push({ type: 'REPETITIONS', cible, repetitions: Number(serie[1]), effort: etapes[0].etape, recup: etapes[1]?.etape ?? null });
      continue;
    }
    const type = Object.keys(TITRES).find((k) => TITRES[k] === titre);
    if (!type || etapes.length !== 1 || etapes[0].recup) return null;
    blocs.push({ type, cible, etape: etapes[0].etape });
  }
  return blocs;
}

// --- Consignes d'une séance structurée (F-137) ---

// Texte libre gardé après les étapes ou les exercices (watts, allures, matériel...), rangé dans "description". Il tient
// sur une ligne qui ne commence pas par "- " : Intervals.icu et la montre n'y lisent pas d'étape. "3x8" devient "3 x 8",
// car "3x" est la marque d'une répétition.
const ENTETE_CONSIGNES = 'Consignes : ';

// Séance structurée -> texte complet envoyé à Intervals.icu : étapes, puis consignes.
export function contenuVersTexte(s) {
  const consignes = String(s.description ?? '').replace(/\s+/g, ' ').replace(/(\d)x(?=\s|\d|$)/gi, '$1 x ').replace(/ {2,}/g, ' ').trim();
  return [blocsVersTexte(s.blocs, s.sport), consignes ? ENTETE_CONSIGNES + consignes : ''].filter(Boolean).join('\n\n');
}

// Texte -> { blocs, description } : blocs null et texte intact si les étapes ne viennent pas de l'appli.
export function texteVersContenu(texte) {
  const t = String(texte ?? '').replace(/\r\n/g, '\n');
  const i = t.lastIndexOf(`\n\n${ENTETE_CONSIGNES}`);
  const blocs = texteVersBlocs(i === -1 ? t : t.slice(0, i));
  if (!blocs) return { blocs: null, description: texte || null };
  return { blocs, description: i === -1 ? null : t.slice(i + 2 + ENTETE_CONSIGNES.length).trim() || null };
}

// --- Étapes en toutes lettres (F-168, F-169) ---

// 90 -> "1 min 30", 5400 -> "1 h 30".
export function dureeLisible(s) {
  const [, h, m, sec] = dureeTexte(s).match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (h) return `${h} h${m ? ` ${m.padStart(2, '0')}` : ''}`;
  if (m) return `${m} min${sec ? ` ${sec.padStart(2, '0')}` : ''}`;
  return `${sec ?? 0} s`;
}

// Blocs -> lignes à lire : [{ nom, detail }]. Chaque zone est chiffrée selon le sport et le profil (reglages, F-176) : allure
// en course et en natation, watts à vélo ; une allure ou une cadence précise de l'étape est dite telle quelle.
const NOMS_ETAPES = { ECHAUFFEMENT: 'Échauffement', RETOUR_CALME: 'Retour au calme' };
function etapeLisible(e, cible, sportCode, reglages) {
  const quantite = !e.distance_m ? dureeLisible(e.duree_s) : sportCode !== 'NATATION' && e.distance_m >= 1000
    ? `${String(e.distance_m / 1000).replace('.', ',')} km` : `${e.distance_m} m`;
  if (e.allure_s) return `${quantite} à ${allureTexte(e.allure_s)} /km`;
  const cibles = [cibleZone(e.zone, cible, sportCode, reglages), sportCode === 'VELO' && e.cadence ? `${e.cadence} tr/min` : ''].filter(Boolean).join(', ');
  return `${quantite}${e.zone ? ` en Z${e.zone}` : ''}${cibles ? ` (${cibles})` : ''}`;
}
export function resumeEtapes(blocs, sportCode, reglages = null) {
  const lisible = (e, cible) => etapeLisible(e, cible, sportCode, reglages);
  return blocs.map((b) => {
    if (b.type === 'REPETITIONS') {
      return { nom: `${b.repetitions} fois`, detail: `${lisible(b.effort, b.cible)}${b.recup ? `, puis ${b.recup.zone > 1 ? '' : 'récupération : '}${lisible(b.recup, b.cible)}` : ''}` };
    }
    const repos = b.type === 'CONTINU' && !b.etape.allure_s && (!b.etape.zone || b.etape.zone === 1);
    return { nom: NOMS_ETAPES[b.type] ?? (repos ? 'Récupération' : 'Effort continu'), detail: lisible(b.etape, b.cible) };
  });
}

// L'étape la plus dure (à zone égale, la plus longue), en une ligne : "5 x 4 min en Z4 (225 à 262 W)" ; '' sans étape chiffrable.
export function etapePrincipale(seance, reglages = null) {
  if (!seance.blocs?.length || estSeanceExercices(seance)) return '';
  const poids = ({ e, n }) => (zoneEtape(e, reglages?.allure_seuil_ms) ?? (e.allure_s ? 5 : 0)) * 1e6 + n * (e.duree_s ?? e.distance_m / 3);
  const etapes = seance.blocs.map((b) => ({ e: b.effort ?? b.etape, n: b.repetitions ?? 1, cible: b.cible }));
  const { e, n, cible } = etapes.reduce((a, b) => (poids(b) > poids(a) ? b : a));
  if (!e.zone && !e.allure_s) return '';
  return `${n > 1 ? `${n} x ` : ''}${etapeLisible(e, cible, seance.sport, reglages)}`;
}

// --- Saisie et contrôles ---

// Durée d'une séance saisie en h:mm, "1h30", "1h" ou minutes seules -> secondes, ou null.
export function lireDureeSaisie(texte) {
  const t = String(texte ?? '').replace(/\s+/g, '');
  if (/^\d+$/.test(t)) return Number(t) * 60;
  const h = t.match(/^(\d{1,2})h$/);
  if (h) return Number(h[1]) * 3600;
  const hm = t.match(/^(\d{1,2})[:h](\d{2})$/);
  if (hm && Number(hm[2]) < 60) return Number(hm[1]) * 3600 + Number(hm[2]) * 60;
  return null;
}

// Distance saisie -> mètres ; null si vide, NaN si illisible. Natation en mètres, autres sports en km ; "1 500", "1500 m",
// "1,5 km" acceptés ; en natation, un nombre à virgule est en km (personne ne nage 1,5 m).
export function lireDistanceSaisie(texte, sportCode) {
  const t = String(texte ?? '').replace(/\s+/g, '').replace(',', '.').toLowerCase();
  if (!t) return null;
  const m = t.match(/^(\d+(?:\.\d+)?)(km|m)?$/);
  if (!m) return NaN;
  const unite = m[2] ?? (sportCode === 'NATATION' && !m[1].includes('.') ? 'm' : 'km');
  return Math.round(Number(m[1]) * (unite === 'km' ? 1000 : 1));
}

// F-43, D-77 : ce que j'ai changé dans une séance simple et qu'Intervals.icu n'a pas repris ('distance', 'duree'). Quand la description contient
// des étapes ("- 1000mtr Z2"), il recalcule les totaux avec elles et ignore les champs.
export function totauxRecalcules(voulue, enregistree, origine = {}) {
  if (voulue.blocs?.length || voulue.sport === 'REPOS') return [];
  const perdu = (champ, tolerance) => [enregistree, origine]
    .every((autre) => Math.abs((voulue[champ] || 0) - (autre[champ] || 0)) > tolerance);
  return [perdu('distance_m', 1) && 'distance', perdu('duree_s', 59) && 'duree'].filter(Boolean);
}

// Durée d'une étape saisie en m:ss ou minutes seules -> secondes, ou null.
export function lireDureeEtape(texte) {
  const t = String(texte ?? '').replace(/\s+/g, '');
  if (/^\d+$/.test(t)) return Number(t) * 60;
  const ms = t.match(/^(\d{1,3}):(\d{2})$/);
  if (ms && Number(ms[2]) < 60) return Number(ms[1]) * 60 + Number(ms[2]);
  return null;
}

const deux = (n) => String(n).padStart(2, '0');

// Secondes -> "h:mm" pour préremplir la durée d'une séance.
export function formaterDureeSaisie(s) {
  if (!s) return '';
  const minutes = Math.round(s / 60);
  return `${Math.floor(minutes / 60)}:${deux(minutes % 60)}`;
}

// Secondes -> "hh:mm" pour le champ de durée de la séance, choisi avec la même roue que l'heure (F-40, D-40).
// Au plus 23:59 (limite du champ). Sans durée : 00:00 et non vide, car la roue d'un champ vide s'ouvre sur l'heure
// actuelle sur iPhone (D-69) ; 00:00 est relu comme une absence de durée.
export const DUREE_CHAMP_VIDE = '00:00';
export function formaterDureeChamp(s) {
  if (!s) return DUREE_CHAMP_VIDE;
  const minutes = Math.min(23 * 60 + 59, Math.round(s / 60));
  return `${deux(Math.floor(minutes / 60))}:${deux(minutes % 60)}`;
}

// Secondes -> "m:ss" pour préremplir la durée d'une étape.
export function formaterDureeEtape(s) {
  if (!s) return '';
  return `${Math.floor(s / 60)}:${deux(Math.round(s % 60))}`;
}

// Séance structurée de départ, à ajuster (R-02 : programmer en moins d'une minute) :
// échauffement 15 min Z2, 5 x 4 min Z4 avec 2 min de récupération Z1, retour au calme 10 min Z1.
export function modeleParDefaut(sportCode) {
  const cible = cibleParDefaut(sportCode);
  return [
    { type: 'ECHAUFFEMENT', cible, etape: { duree_s: 900, zone: 2 } },
    { type: 'REPETITIONS', cible, repetitions: 5, effort: { duree_s: 240, zone: 4 }, recup: { duree_s: 120, zone: 1 } },
    { type: 'RETOUR_CALME', cible, etape: { duree_s: 600, zone: 1 } },
  ];
}

// Durée totale des étapes en temps (affichage indicatif) ; une étape en distance ne compte que si elle a une allure (F-169).
export function dureeTotaleBlocs(blocs) {
  const duree = (e) => (!e ? 0 : !e.distance_m ? e.duree_s ?? 0 : Math.round((e.distance_m / 1000) * (e.allure_s || 0)));
  return blocs.reduce((total, b) => total + (estBlocExercices(b) ? dureeBlocExercices_s(b) : b.type === 'REPETITIONS'
    ? b.repetitions * (duree(b.effort) + duree(b.recup))
    : duree(b.etape)), 0);
}

// Contrôle d'une séance avant envoi (F-40, F-41). Renvoie { champ: message } ; vide si tout est correct.
export function validerSeance(s) {
  const erreurs = {};
  if (!String(s.titre ?? '').trim()) erreurs.titre = 'Champ obligatoire.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.date ?? '')) erreurs.date = 'Choisis une date.';
  if (!s.sport) erreurs.sport = 'Champ obligatoire.';
  // Heure facultative (F-40, F-81) : hh:mm, de 00:00 à 23:59.
  if (s.heure !== null && s.heure !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.heure)) erreurs.heure = 'Heure attendue au format hh:mm.';
  const etapeValide = (e) => Boolean(e) && ((e.duree_s ?? 0) > 0 || (e.distance_m ?? 0) > 0)
    && (e.zone === null || e.zone === undefined || (Number.isInteger(e.zone) && e.zone >= 1 && e.zone <= 5));
  (s.blocs ?? []).forEach((b, i) => {
    if ([b.etape, b.effort, b.recup].some((e) => e && !allureValide(e.allure_s))) { erreurs[`blocs.${i}`] = 'Allure attendue en min/km, par exemple 4:30.'; return; } // F-169
    if ([b.etape, b.effort, b.recup].some((e) => e && !cadenceValide(e.cadence))) { erreurs[`blocs.${i}`] = 'Cadence attendue entre 30 et 150 tr/min.'; return; } // F-176
    if (estBlocExercices(b)) { // F-160
      const erreur = s.sport !== 'RENFO' || !estSeanceExercices(s)
        ? "Les exercices vont dans une séance de renfo, sans bloc d'endurance." : validerBlocExercices(b);
      if (erreur) erreurs[`blocs.${i}`] = erreur;
    } else if (b.type === 'REPETITIONS') {
      if (!Number.isInteger(b.repetitions) || b.repetitions < 1 || b.repetitions > 50) erreurs[`blocs.${i}`] = 'Répétitions : entre 1 et 50.';
      else if (!etapeValide(b.effort) || (b.recup && !etapeValide(b.recup))) erreurs[`blocs.${i}`] = 'Indique une durée ou une distance.';
    } else if (!etapeValide(b.etape)) {
      erreurs[`blocs.${i}`] = 'Indique une durée ou une distance.';
    }
  });
  return erreurs;
}
