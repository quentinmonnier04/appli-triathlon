// Import d'un plan d'entraînement préparé avec Claude (F-134). Fonctions pures.
// L'appli fournit une consigne à coller dans une conversation Claude ; Claude répond par un texte JSON que l'appli relit,
// contrôle et transforme en séances de Mes séances et en blocs. Le texte vient de l'extérieur : seuls les champs connus
// sont repris, chaque valeur est contrôlée, et l'affichage passe par echapperHtml (0.3).

import { SPORTS, sport } from './sports.js';
import { TYPES_BLOC, cibleParDefaut } from './seance.js';
import { libelleType, TYPES_PAR_SPORT } from './types-seance.js';
import { BLOC_PAR_DEFAUT, ORDRE_SPORTS, PROGRESSIONS, TEMPS_MAX_MIN } from './progression.js';
import { titreVariante, validerBlocs, vueDuPlan } from './blocs.js';
import { lundiSuivant, estSansCourse, reglagesPourObjectif } from './plan.js';
import { lireAllure } from './allures.js';
import { lireCadence } from './cibles.js';
import { joursEntre } from './dates.js';
import { normaliserBloc, validerBlocExercices } from './renforcement.js';
import { resumeOccupations, semainesJusqua } from './repartition.js';

export const TEXTE_MAX = 300000; // caractères ; un plan d'un an tient largement dedans
export const SEANCES_MAX = 250; // F-137 : un plan daté de six mois a près de 150 séances différentes
export const BLOCS_MAX = 40;

// Sports acceptés dans un plan (un enchaînement se note comme deux séances le même jour).
export const SPORTS_IMPORT = SPORTS.map((s) => s.code).filter((c) => c !== 'ENCHAINEMENT');
// Sports d'un objectif : une course, ou un programme sans course (RENFO, AUTRE : la date est alors la fin du programme).
const SPORTS_VISES = ['ENCHAINEMENT', 'CAP', 'VELO', 'NATATION', 'RENFO', 'AUTRE'];
const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

const cle = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
const AUTRES_NOMS = {
  COURSE: 'CAP', 'COURSE A PIED': 'CAP', RUN: 'CAP', RUNNING: 'CAP', TRAIL: 'CAP', CYCLISME: 'VELO', BIKE: 'VELO', RIDE: 'VELO',
  SWIM: 'NATATION', RENFORCEMENT: 'RENFO', MUSCULATION: 'RENFO', MUSCU: 'RENFO', TRIATHLON: 'ENCHAINEMENT',
};

// Nom de sport écrit par Claude -> code de l'appli, ou null.
export function lireSport(texte) {
  const t = cle(texte);
  const trouve = SPORTS.find((s) => s.code === t || cle(s.libelle) === t);
  return trouve?.code ?? AUTRES_NOMS[t] ?? null;
}

// --- Texte collé -> objet ---

const ERREURS_JSON = {
  VIDE: "Colle d'abord la réponse de Claude.",
  LONG: 'Texte trop long pour un plan.',
  COUPE: 'Le plan est coupé avant la fin. Demande à Claude de le redonner en entier, puis colle toute sa réponse.',
  FORMAT: "Ce texte n'est pas un plan au format de l'appli. Donne d'abord la consigne à Claude.",
  RIEN: "Aucun plan trouvé dans ce texte. Donne d'abord la consigne à Claude, puis colle toute sa réponse.",
};

// Plan contenu dans un texte : { objet } ou { erreur }.
export function extraireJson(texte) {
  const { objet, code } = objetJson(texte, ['blocs', 'seances']);
  return code ? { erreur: ERREURS_JSON[code] } : { objet };
}

// Objet JSON contenu dans un texte (la réponse entière de Claude peut être collée, phrases et ``` compris) : le premier
// qui a une des listes attendues. { objet } ou { code } : VIDE, LONG, COUPE, FORMAT, RIEN. Sert aussi à F-157.
export function objetJson(texte, listes) {
  const t = String(texte ?? '').replace(/^\uFEFF/, '');
  if (!t.trim()) return { code: 'VIDE' };
  if (t.length > TEXTE_MAX) return { code: 'LONG' };
  let coupe = false;
  let premiere = null;
  for (let i = t.indexOf('{'); i !== -1; i = t.indexOf('{', i + 1)) {
    const fin = finObjet(t, i);
    if (fin === -1) { coupe = true; break; }
    const objet = analyser(t.slice(i, fin + 1));
    if (objet && listes.some((l) => Array.isArray(objet[l]))) return { objet };
    premiere ??= objet;
    i = fin;
  }
  if (coupe) return { code: 'COUPE' };
  return { code: premiere ? 'FORMAT' : 'RIEN' };
}

// Position de l'accolade qui ferme l'objet ouvert en "debut" (accolades dans les textes ignorées), ou -1.
function finObjet(t, debut) {
  let niveau = 0;
  let dansTexte = false;
  for (let i = debut; i < t.length; i += 1) {
    const c = t[i];
    if (dansTexte) {
      if (c === '\\') i += 1;
      else if (c === '"') dansTexte = false;
    } else if (c === '"') dansTexte = true;
    else if (c === '{') niveau += 1;
    else if (c === '}') { niveau -= 1; if (!niveau) return i; }
  }
  return -1;
}

// JSON.parse ; en cas d'échec, second essai sans les défauts courants (guillemets courbes du clavier, virgule en trop).
function analyser(t) {
  const essais = [t, t.replace(/[\u201c\u201d]/g, '"').replace(/\u00a0/g, ' ').replace(/,(\s*[}\]])/g, '$1')];
  for (const essai of essais) {
    try { return JSON.parse(essai); } catch { /* essai suivant */ }
  }
  return null;
}

// --- Contrôle et conversion ---

const nombre = (v) => {
  const n = typeof v === 'string' && v.trim() ? Number(v.replace(',', '.')) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};
const entier = (v, min, max) => {
  const n = nombre(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};
const absent = (v) => v === undefined || v === null || v === '';
const texteCourt = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim().slice(0, max) : '');

// Durée et distance d'une étape ou d'une séance : duree_min, duree_s, distance_m, distance_km. null si rien de valable.
function lireQuantite(e) {
  const secondes = !absent(e?.duree_s) ? nombre(e.duree_s) : (nombre(e?.duree_min) ?? 0) * 60;
  const metres = !absent(e?.distance_m) ? nombre(e.distance_m) : (nombre(e?.distance_km) ?? 0) * 1000;
  const duree_s = secondes > 0 && secondes <= 86400 ? Math.round(secondes) : null;
  const distance_m = metres > 0 && metres <= 1000000 ? Math.round(metres) : null;
  return duree_s || distance_m ? { duree_s, distance_m } : null;
}

// Étape d'une séance structurée : distance ou durée (la distance l'emporte, comme dans l'éditeur), et zone facultative.
function lireEtape(e, codeSport) {
  const q = lireQuantite(e);
  if (!q) return null;
  const zone = absent(e.zone) ? null : entier(String(e.zone).replace(/^z/i, ''), 1, 5);
  if (!absent(e.zone) && zone === null) return null;
  const allure_s = codeSport === 'CAP' ? lireAllure(e.allure) : null; // F-169
  const cadence = codeSport === 'VELO' ? lireCadence(e.cadence) : null; // F-176
  if (Number.isNaN(allure_s) || Number.isNaN(cadence)) return null;
  return { ...(q.distance_m ? { distance_m: q.distance_m } : { duree_s: q.duree_s }), zone, ...(allure_s ? { allure_s } : {}), ...(cadence ? { cadence } : {}) };
}

const TYPES_ETAPE = Object.fromEntries(TYPES_BLOC.flatMap((t) => [[t.code, t.code], [cle(t.libelle), t.code]]));
const CIBLES_LUES = { FC: 'HR', HR: 'HR', ALLURE: 'PACE', PACE: 'PACE', PUISSANCE: 'POWER', POWER: 'POWER' };

// Étapes écrites par Claude -> blocs de séance (logique/seance.js), ou null si l'une est illisible.
function lireEtapes(etapes, codeSport, cibleSeance) {
  const blocs = etapes.map((x) => {
    const type = TYPES_ETAPE[cle(x?.type).replace(/_/g, ' ')] ?? TYPES_ETAPE[cle(x?.type)];
    const cible = CIBLES_LUES[cle(x?.cible ?? cibleSeance)] ?? cibleParDefaut(codeSport);
    if (type === 'REPETITIONS') {
      const repetitions = entier(x.nombre ?? x.repetitions, 1, 50);
      const effort = lireEtape(x.effort, codeSport);
      const recup = x.recup ? lireEtape(x.recup, codeSport) : null;
      return repetitions && effort && !(x.recup && !recup) ? { type, cible, repetitions, effort, recup } : null;
    }
    const etape = type ? lireEtape(x, codeSport) : null;
    return etape ? { type, cible, etape } : null;
  });
  return blocs.includes(null) ? null : blocs;
}

// Renforcement : blocs d'exercices { type: 'EXERCICES', nom, tours, exercices } dans "etapes", ou liste "exercices" seule.
// Renvoie { blocs } ou { erreur } ; contrôle et nettoyage : logique/renforcement.js.
function lireExercices(s) {
  const bruts = Array.isArray(s.exercices) && s.exercices.length ? [{ ...s, nom: null }] : s.etapes;
  const blocs = [];
  for (const b of bruts) {
    if (!Array.isArray(b?.exercices) || !b.exercices.length) return { erreur: 'un bloc ne contient aucun exercice.' };
    const vide = (v) => (absent(v) ? null : nombre(v) ?? NaN);
    const brut = {
      type: 'EXERCICES',
      nom: texteCourt(b.nom, 40) || null,
      tours: absent(b.tours) ? 1 : nombre(b.tours),
      repos_tours_s: vide(b.repos_tours_s),
      exercices: b.exercices.map((e) => ({
        nom: texteCourt(e?.nom, 60), series: vide(e?.series), repetitions: vide(e?.repetitions), duree_s: vide(e?.duree_s),
        charge_kg: vide(e?.charge_kg) || null, repos_s: vide(e?.repos_s), par_cote: e?.par_cote === true,
      })),
    };
    const erreur = validerBlocExercices(brut);
    if (erreur) return { erreur };
    blocs.push(normaliserBloc(brut));
  }
  return { blocs };
}

function lireSeance(s, i, erreurs, lireDescription) {
  const titre = texteCourt(s?.titre, 80);
  const nom = titre ? `Séance "${titre}"` : `Séance ${i + 1}`;
  const code = lireSport(s?.sport);
  if (!titre) erreurs.push(`${nom} : titre manquant.`);
  if (!code || !SPORTS_IMPORT.includes(code)) { erreurs.push(`${nom} : sport inconnu (${texteCourt(s?.sport, 30) || 'vide'}).`); return null; }
  const base = { ref: texteCourt(s.id, 60) || titre, sport: code, titre: titre || sport(code).libelle, duree_s: null, distance_m: null, description: null, blocs: null };
  const description = typeof s.description === 'string' ? s.description.trim().slice(0, 2000) : '';
  if (code === 'REPOS') return { ...base, description };
  const type = libelleType(texteCourt(s.type, 30));
  if (type) base.type_seance = type;
  const etapes = Array.isArray(s.etapes) ? s.etapes : [];
  if (code === 'RENFO' && ((Array.isArray(s.exercices) && s.exercices.length) || etapes.some((e) => Array.isArray(e?.exercices)))) {
    const { blocs, erreur } = lireExercices(s);
    if (erreur) erreurs.push(`${nom} : ${erreur}`);
    return { ...base, blocs: blocs ?? null, description: description || null };
  }
  if (etapes.length) {
    const blocs = lireEtapes(s.etapes, code, s.cible);
    if (!blocs) erreurs.push(`${nom} : une étape est incomplète (type, durée ou distance, zone de 1 à 5, allure comme 4:30, cadence de 30 à 150).`);
    return { ...base, blocs, description: description || null };
  }
  const q = lireQuantite(s);
  // F-168 : des intervalles décrits en toutes lettres deviennent des étapes ; le texte reste dans les consignes.
  const lu = lireDescription?.(description, { sport: code, titre: base.titre, duree_s: q?.duree_s });
  if (lu) return { ...base, blocs: lu.blocs, description: description || null, etapes_lues: true };
  if (!q) erreurs.push(`${nom} : indique une durée, une distance ou des étapes.`);
  return { ...base, ...(q ?? {}), description: description || null };
}

function lireJour(v) {
  const n = entier(v, 1, 7);
  if (n) return n;
  const i = JOURS.indexOf(cle(v).toLowerCase());
  return i === -1 ? null : i + 1;
}

// "7:30", "07:30", "18h" ou "18h30" -> "hh:mm" ; null si absent ; undefined si illisible.
function lireHeure(v) {
  if (absent(v)) return null;
  const m = String(v).trim().match(/^(\d{1,2})(?:[:h](\d{2})?)$/i);
  if (!m || Number(m[1]) > 23 || Number(m[2] ?? 0) > 59) return undefined;
  return `${m[1].padStart(2, '0')}:${m[2] ?? '00'}`;
}

function lireBloc(b, i, seances, erreurs) {
  const nom = texteCourt(b?.nom, 40) || `Bloc ${i + 1}`;
  const dit = (texte) => erreurs.push(`Bloc "${nom}" : ${texte}`);
  const travail = entier(b?.semaines_travail, 1, 20);
  const coupures = absent(b?.semaines_coupure) ? 0 : entier(b.semaines_coupure, 0, 3);
  const pct = absent(b?.volume_coupure) ? BLOC_PAR_DEFAUT.coupure_pct : entier(b.volume_coupure, 20, 100);
  if (!travail) dit('nombre de semaines de travail attendu entre 1 et 20.');
  if (coupures === null) dit('de 0 à 3 semaines de coupure.');
  if (pct === null) dit('volume de coupure attendu entre 20 et 100 %.');

  const emplacements = [];
  for (const p of Array.isArray(b?.semaine_type) ? b.semaine_type : []) {
    const cherche = texteCourt(p?.seance, 80);
    const rang = seances.findIndex((s) => s && (s.ref === cherche || s.titre === cherche));
    const jour = lireJour(p?.jour);
    const heure = lireHeure(p?.heure);
    if (rang === -1) dit(`la séance "${cherche}" n'est pas dans la liste des séances.`);
    else if (!jour) dit(`jour illisible pour "${seances[rang].titre}".`);
    else if (heure === undefined) dit(`heure illisible pour "${seances[rang].titre}".`);
    else emplacements.push({ seanceId: String(rang), jour, heure });
  }
  if (!emplacements.length) dit('aucune séance dans la semaine type.');

  const temps = {};
  for (const [nomSport, liste] of Object.entries(b?.temps && typeof b.temps === 'object' ? b.temps : {})) {
    const code = lireSport(nomSport);
    const minutes = (Array.isArray(liste) ? liste : [liste]).map((m) => nombre(m));
    if (!ORDRE_SPORTS.includes(code)) dit(`sport inconnu dans les temps (${texteCourt(nomSport, 30)}).`);
    else if (!minutes.length || minutes.some((m) => m === null || m < 0 || m > TEMPS_MAX_MIN)) dit(`temps illisible pour ${sport(code).libelle} (minutes par semaine attendues).`);
    else if (travail) temps[code] = Array.from({ length: travail }, (_, j) => Math.round(minutes[Math.min(j, minutes.length - 1)]));
  }
  const progression = PROGRESSIONS.includes(cle(b?.progression)) ? cle(b.progression) : BLOC_PAR_DEFAUT.progression;
  return { nom, semaines: (travail ?? 1) + (coupures ?? 0), coupures: coupures ?? 0, coupure_pct: pct ?? 70, progression, temps, emplacements };
}

function lireObjectif(o, aujourdhui, erreurs) {
  if (!o || typeof o !== 'object') return null;
  const nom = texteCourt(o.nom, 80);
  const code = lireSport(o.sport);
  const date = texteCourt(o.date, 10);
  if (!nom && !date) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) erreurs.push('Objectif : date attendue comme 2027-05-16.');
  else if (date < aujourdhui) erreurs.push('Objectif : la date est déjà passée.');
  if (!SPORTS_VISES.includes(code)) erreurs.push('Objectif : sport attendu parmi TRIATHLON, CAP, VELO, NATATION, ou AUTRE sans course.');
  return { nom: nom || 'Objectif', date, sport: code };
}

// Texte collé -> { plan, erreurs }. plan = { objectif | null, affutage | null, seances, blocs } ; seanceId d'un emplacement
// = rang de la séance dans la liste (remplacé par son identifiant à l'enregistrement). Une erreur empêche l'import.
// lireDescription : lecture des étapes dans une description (F-168, logique/description-seance.js), facultative ; lues = titres
// des séances concernées.
export function lirePlanClaude(texte, aujourdhui, lireDescription = null) {
  const { objet, erreur } = extraireJson(texte);
  if (erreur) return { plan: null, erreurs: [erreur] };
  const erreurs = [];
  const brutes = Array.isArray(objet.seances) ? objet.seances : [];
  const brutsBlocs = Array.isArray(objet.blocs) ? objet.blocs : [];
  if (!brutes.length) erreurs.push('Le plan ne contient aucune séance.');
  if (!brutsBlocs.length) erreurs.push('Le plan ne contient aucun bloc.');
  if (brutes.length > SEANCES_MAX) erreurs.push(`Trop de séances différentes (${SEANCES_MAX} au plus).`);
  if (brutsBlocs.length > BLOCS_MAX) erreurs.push(`Trop de blocs (${BLOCS_MAX} au plus).`);
  if (erreurs.length) return { plan: null, erreurs };

  const seances = brutes.map((s, i) => lireSeance(s, i, erreurs, lireDescription));
  const refs = seances.filter(Boolean).map((s) => s.ref);
  const doubles = [...new Set(refs.filter((r, i) => refs.indexOf(r) !== i))];
  if (doubles.length) erreurs.push(`Deux séances portent le même id : ${doubles.join(', ')}.`);
  const blocs = brutsBlocs.map((b, i) => lireBloc(b, i, seances, erreurs));
  let affutage = null;
  if (Array.isArray(objet.affutage)) {
    affutage = objet.affutage.map((n) => entier(n, 20, 100));
    if (affutage.length > 4 || affutage.includes(null)) { erreurs.push("Affûtage : jusqu'à 4 semaines, entre 20 et 100 %."); affutage = null; }
  }
  const objectif = lireObjectif(objet.objectif, aujourdhui, erreurs);
  if (estSansCourse(objectif)) affutage = null; // F-164 : pas d'affûtage, celui qui est enregistré reste pour une autre fois
  if (!erreurs.length) erreurs.push(...Object.values(validerBlocs(blocs)));
  if (erreurs.length) return { plan: null, erreurs: [...new Set(erreurs)] };
  return { plan: { objectif, affutage, seances: seances.map(({ ref, etapes_lues, ...s }) => s), blocs }, erreurs, lues: seances.filter((s) => s.etapes_lues).map((s) => s.titre) };
}

// --- Aperçu avant l'import ---

// Vue du plan importé seul (logique/blocs.js, vueDuPlan) et place dans le calendrier : passees = semaines du plan avant
// lundi prochain (elles ne seront pas envoyées), libres = semaines entre lundi prochain et le début du plan.
export function apercuImport(plan, { reglages, objectif, allures = {}, aujourdhui }) {
  const seances = plan.seances.map((s, i) => ({ ...s, id: String(i) }));
  const vue = vueDuPlan({ seances, blocs: plan.blocs, reglages: reglagesPourObjectif({ ...reglages, affutage: plan.affutage ?? reglages.affutage }, objectif), dateCourse: objectif?.date ?? null, allures });
  const debut = vue.semaines[0]?.lundi ?? null;
  const ecart = debut ? Math.round(joursEntre(lundiSuivant(aujourdhui), debut) / 7) : 0;
  return { vue, debut, passees: Math.min(vue.semaines.length, Math.max(0, -ecart)), libres: Math.max(0, ecart) };
}

// --- Enregistrement ---

// Une séance du plan est-elle déjà dans Mes séances, à l'identique ? voulu, existant : corps envoyés à la bibliothèque
// (versSeanceBibliotheque). Évite les doublons quand un plan est importé deux fois ou qu'un import est repris.
export function memeSeance(voulu, existant) {
  const sansOrdre = (v) => JSON.stringify(Array.isArray(v) ? [...v].sort() : v);
  return Object.keys(voulu).every((k) => k === 'folder_id' || sansOrdre(voulu[k]) === sansOrdre(existant[k]));
}

// Séances à créer, avec un titre libre dans Mes séances : [{ seance, id }], id = séance identique déjà présente ou null.
export function preparerSeances(seances, existantes, versCorps) {
  const titres = existantes.map((s) => s.titre);
  const visibles = existantes.filter((s) => !s.retiree);
  return seances.map((s) => {
    const corps = versCorps(s);
    const deja = visibles.find((e) => memeSeance(corps, versCorps(e)));
    if (deja) return { seance: deja, id: String(deja.id) };
    const titre = titreVariante(s.titre, titres);
    titres.push(titre);
    return { seance: { ...s, titre }, id: null };
  });
}

// Blocs du plan avec les vrais identifiants : ids[rang de la séance].
export function blocsAvecIdentifiants(blocs, ids) {
  return blocs.map((b) => ({ ...structuredClone(b), emplacements: b.emplacements.map((e) => ({ ...e, seanceId: String(ids[Number(e.seanceId)]) })) }));
}

// --- Consigne à donner à Claude ---

const MODELE = {
  objectif: { nom: 'Nom de la course', date: '2027-05-16', sport: 'TRIATHLON' },
  affutage: [70, 50],
  seances: [
    {
      id: 'seuil-cap', sport: 'CAP', titre: 'Seuil 5 x 4 min', type: 'Seuil', cible: 'ALLURE', etapes: [
        { type: 'ECHAUFFEMENT', duree_min: 15, zone: 2 },
        { type: 'REPETITIONS', nombre: 5, effort: { duree_min: 4, zone: 4 }, recup: { duree_min: 2, zone: 1 } },
        { type: 'RETOUR_CALME', duree_min: 10, zone: 1 },
      ],
    },
    { id: 'endurance-velo', sport: 'VELO', titre: 'Endurance vélo', type: 'Endurance', cible: 'FC', etapes: [{ type: 'CONTINU', duree_min: 90, zone: 2 }] },
    { id: 'nat-technique', sport: 'NATATION', titre: 'Technique', type: 'Technique', cible: 'ALLURE', etapes: [{ type: 'CONTINU', distance_m: 1500, zone: 2 }] },
    {
      id: 'renfo-jambes', sport: 'RENFO', titre: 'Renfo jambes et gainage', type: 'Force', etapes: [
        { type: 'EXERCICES', nom: 'Jambes', exercices: [
          { nom: 'Squat', series: 4, repetitions: 10, charge_kg: 40, repos_s: 90 },
          { nom: 'Fentes', series: 3, repetitions: 12, repos_s: 60, par_cote: true },
        ] },
        { type: 'EXERCICES', nom: 'Gainage', tours: 3, repos_tours_s: 60, exercices: [{ nom: 'Planche', series: 1, duree_s: 45 }] },
      ],
    },
  ],
  blocs: [
    {
      nom: 'Bloc 1 : base', semaines_travail: 3, semaines_coupure: 1, volume_coupure: 60, progression: 'VOLUME',
      semaine_type: [
        { seance: 'renfo-jambes', jour: 'lundi', heure: '18:00' },
        { seance: 'nat-technique', jour: 'mardi', heure: '12:15' },
        { seance: 'seuil-cap', jour: 'jeudi', heure: '18:30' },
        { seance: 'endurance-velo', jour: 'dimanche' },
      ],
      temps: { VELO: [90, 105, 120] },
    },
  ],
};

// Texte à coller dans une conversation Claude. objectif : celui de l'appli, ou null.
// disponibilites : créneaux occupés de Mes disponibilités (F-135), donnés sans leur nom.
export function consigneClaude({ aujourdhui, objectif = null, disponibilites = null }) {
  const lundi = lundiSuivant(aujourdhui);
  const semaines = objectif ? Math.max(1, Math.floor(joursEntre(lundi, objectif.date) / 7) + 1) : null;
  const occupe = resumeOccupations(disponibilites, lundi, Math.min(30, objectif ? semainesJusqua(lundi, objectif.date) : 16));
  const types = SPORTS_IMPORT.filter((c) => TYPES_PAR_SPORT[c]).map((c) => `${c} (${TYPES_PAR_SPORT[c].map(([, l]) => l).join(', ')})`).join(' ; ');
  return `Je veux entrer mon plan d'entraînement dans mon application. Si nous avons déjà construit un plan dans cette conversation, convertis-le fidèlement. Sinon, pose-moi d'abord les questions utiles (objectif, niveau, sports, jours et heures disponibles, volume par semaine), puis construis-le.

Aujourd'hui : ${aujourdhui}. Le plan peut commencer le lundi ${lundi}.${objectif ? `
${estSansCourse(objectif) ? `Mon programme dans l'appli : "${objectif.nom}", sans course, jusqu'au ${objectif.date} (sport AUTRE).` : `Mon objectif dans l'appli : "${objectif.nom}", le ${objectif.date}, sport ${objectif.sport === 'ENCHAINEMENT' ? 'TRIATHLON' : objectif.sport}.`} Du ${lundi} à cette semaine-là comprise, il y a ${semaines} semaine${semaines > 1 ? 's' : ''}.` : ''}${occupe ? `

Mes créneaux déjà pris (cours, travail). Ne place aucune séance dessus et donne une heure à chaque séance. L'appli décale d'elle-même une séance gênée une semaine donnée : garde une semaine type simple, sans faire un bloc par semaine pour cette raison.
${occupe}` : ''}

Quand le plan est prêt, réponds avec un seul bloc de code JSON, complet et valide, sans commentaire dedans, exactement dans ce format (les valeurs sont un exemple) :

${JSON.stringify(MODELE, null, 1)}

Règles :
- "seances" est la liste des séances différentes, chacune avec un "id" unique. "blocs" les place dans la semaine par leur "id". ${SEANCES_MAX} séances et ${BLOCS_MAX} blocs au plus.
- "sport" : ${SPORTS_IMPORT.join(', ')}. CAP = course à pied, RENFO = renforcement ou musculation. Un enchaînement vélo puis course = deux séances le même jour.
- "type" (facultatif), selon le sport : ${types}.
- "etapes" : ECHAUFFEMENT, CONTINU, REPETITIONS ou RETOUR_CALME, dans l'ordre, obligatoires dès qu'une séance contient des intervalles. Chaque étape a "duree_min", "duree_s" ou "distance_m" (une seule), et une "zone" de 1 (très facile) à 5 (très dur).
- CAP : ajoute "allure" en min/km ("4:30") à chaque étape dont l'allure est connue, en plus de la "zone". Je raisonne en min/km pour la course.
- VELO : ajoute "cadence" en tr/min (90) aux étapes où elle compte ; laisse-la absente ailleurs.
- RENFO : "etapes" contient des blocs EXERCICES. Chaque exercice a "nom", "series" (1 à 20) et soit "repetitions" (1 à 200), soit "duree_s" (1 à 3600), jamais les deux. Facultatifs : "charge_kg", "repos_s" (entre les séries), "par_cote": true. Pour un circuit, mets "tours" et "repos_tours_s" sur le bloc. N'invente pas de charge : demande-la-moi ou ne la mets pas.
- "cible" : FC, ALLURE ou PUISSANCE, pour toute la séance ou étape par étape.
- "description" (facultatif, tous les sports) : les consignes que les étapes ne disent pas (watts, matériel, éducatifs, nutrition).
- Pour les autres sports, une séance sans étapes a "duree_min" ou "distance_m" et une "description". REPOS n'a besoin que de "id", "sport" et "titre".
- Un bloc = des semaines de travail qui suivent la même semaine type, puis 0 à 3 semaines de coupure à "volume_coupure" % du volume. Si les séances changent d'une semaine à l'autre, fais un bloc par semaine ("semaines_travail": 1, "semaines_coupure": 0).
- "temps" (facultatif) : minutes par semaine de travail, pour chaque sport dont le volume change. La première valeur est le total des séances de ce sport dans la semaine type. L'appli allonge les séances pour atteindre ces minutes. "progression" : VOLUME allonge l'endurance, MIXTE augmente aussi les répétitions.
- "jour" : lundi à dimanche. "heure" est facultative.
- "affutage" : volume des dernières semaines avant la course, semaine de la course comprise, en % de la dernière semaine de travail. Ces semaines s'ajoutent après les blocs, ne les compte pas dans les blocs. Mets [] s'il n'y en a pas.
- "objectif" : la course, avec le sport TRIATHLON, CAP, VELO ou NATATION. Sans course, mets le nom du programme, sa date de fin et le sport AUTRE, quels que soient les sports pratiqués, et "affutage": [].
- Le total (semaines des blocs + affûtage) doit être égal au nombre de semaines du plan, semaine de la course ou de la fin comprise.`;
}
