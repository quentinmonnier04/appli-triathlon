// Séances de renforcement et de musculation (F-160 à F-162, D-63) : blocs d'exercices avec séries, répétitions ou durée,
// charge et repos. Fonctions pures.
// Bloc : { type: 'EXERCICES', nom, tours, repos_tours_s, exercices: [{ nom, series, repetitions | duree_s, charge_kg, repos_s, par_cote }] }.
// Texte rangé dans la description Intervals.icu, lisible tel quel. Aucune ligne ne commence par "- " : Intervals.icu n'y
// voit donc pas d'étapes d'endurance (voir logique/seance.js) et garde la durée envoyée par l'appli.
//   Exercices : Haut du corps (3 tours, repos 2m)
//   Développé couché : 4 x 10, 60 kg, repos 1m30s
//   Gainage latéral : 3 x 45s par côté, repos 30s

export const TYPE_EXERCICES = 'EXERCICES';
export const LONGUEUR_NOM = 60;

// Durée estimée : 3 s par répétition ; repos non précisé entre plusieurs séries : 1 min.
const SECONDES_PAR_REPETITION = 3;
const REPOS_ESTIME_S = 60;

// Noms proposés à la saisie ; on peut en écrire d'autres.
export const EXERCICES_COURANTS = [
  'Squat', 'Fentes', 'Soulevé de terre', 'Soulevé de terre roumain', 'Presse à cuisses', 'Hip thrust', 'Pont fessier', 'Mollets debout',
  'Chaise', 'Montées de banc', 'Pompes', 'Développé couché', 'Développé militaire', 'Dips', 'Tractions', 'Rowing', 'Tirage vertical',
  'Élévations latérales', 'Curl biceps', 'Extension triceps', 'Gainage', 'Gainage latéral', 'Relevé de jambes', 'Superman', 'Burpees',
  'Corde à sauter', 'Rameur',
];

export const estBlocExercices = (b) => b?.type === TYPE_EXERCICES;
export const estSeanceExercices = (s) => Boolean(s?.blocs?.length) && s.blocs.every(estBlocExercices);

export const exerciceVide = () => ({ nom: '', series: 3, repetitions: 10, duree_s: null, charge_kg: null, repos_s: 90, par_cote: false });
export const blocExercicesVide = () => ({ type: TYPE_EXERCICES, nom: '', tours: 1, repos_tours_s: null, exercices: [exerciceVide()] });

const ou = (v, defaut = null) => (v === undefined || v === null || v === '' ? defaut : v);

// Une seule ligne, sans tiret au début (ce serait une étape pour Intervals.icu).
const nettoyerNom = (t) => String(t ?? '').replace(/\s+/g, ' ').replace(/^[\s-]+/, '').trim().slice(0, LONGUEUR_NOM).trim();

// Complète les champs facultatifs et nettoie les noms.
export function normaliserBloc(b) {
  return {
    type: TYPE_EXERCICES,
    nom: nettoyerNom(b.nom).replace(/\s*\(\d+ tours?(, repos [^)]*)?\)$/, ''),
    tours: ou(b.tours, 1),
    repos_tours_s: ou(b.repos_tours_s),
    exercices: (Array.isArray(b.exercices) ? b.exercices : []).map((e) => ({
      nom: nettoyerNom(e?.nom),
      series: ou(e?.series),
      repetitions: ou(e?.repetitions),
      duree_s: ou(e?.duree_s),
      charge_kg: ou(e?.charge_kg),
      repos_s: ou(e?.repos_s),
      par_cote: e?.par_cote === true,
    })),
  };
}

const entier = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

// Contrôle d'un bloc : message d'erreur, ou null si tout est correct.
export function validerBlocExercices(bloc) {
  const b = normaliserBloc(bloc);
  if (!entier(b.tours, 1, 20)) return 'Tours : entre 1 et 20.';
  if (b.repos_tours_s !== null && !entier(b.repos_tours_s, 0, 900)) return 'Repos entre les tours : 15 minutes au plus.';
  if (!b.exercices.length) return 'Ajoute au moins un exercice.';
  if (b.exercices.length > 30) return '30 exercices au plus par bloc.';
  for (const [i, e] of b.exercices.entries()) {
    const ici = e.nom || `Exercice ${i + 1}`;
    if (!e.nom) return `${ici} : donne-lui un nom.`;
    if (!entier(e.series, 1, 20)) return `${ici} : entre 1 et 20 séries.`;
    if ((e.repetitions === null) === (e.duree_s === null)) return `${ici} : indique un nombre de répétitions ou une durée.`;
    if (e.repetitions !== null && !entier(e.repetitions, 1, 200)) return `${ici} : entre 1 et 200 répétitions.`;
    if (e.duree_s !== null && !entier(e.duree_s, 1, 3600)) return `${ici} : durée d'une heure au plus.`;
    if (e.charge_kg !== null && !(typeof e.charge_kg === 'number' && e.charge_kg >= 0.5 && e.charge_kg <= 500)) return `${ici} : charge entre 0,5 et 500 kg.`;
    if (e.repos_s !== null && !entier(e.repos_s, 0, 900)) return `${ici} : repos de 15 minutes au plus.`;
  }
  return null;
}

// --- Texte ---

// 90 -> "1m30s" ; 0 -> "0s".
function dureeTexte(s) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}h` : ''}${m ? `${m}m` : ''}${s % 60 ? `${s % 60}s` : ''}` || '0s';
}

const DUREE = '(?:\\d+h)?(?:\\d+m)?(?:\\d+s)?';
function lireDuree(t) {
  const m = String(t ?? '').match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  return m && t ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : null;
}

const kgTexte = (kg) => String(Math.round(kg * 100) / 100).replace('.', ',');

// "4 x 10, 60 kg, repos 1m30s" : sert au texte envoyé et à l'affichage.
export function detailExercice(e) {
  return [
    `${e.series} x ${e.duree_s !== null ? dureeTexte(e.duree_s) : e.repetitions}${e.par_cote ? ' par côté' : ''}`,
    e.charge_kg !== null ? `${kgTexte(e.charge_kg)} kg` : '',
    e.repos_s !== null ? `repos ${dureeTexte(e.repos_s)}` : '',
  ].filter(Boolean).join(', ');
}

// "3 tours, repos 2m", ou '' pour un bloc fait une seule fois.
export function detailTours(b) {
  return b.tours > 1 ? `${b.tours} tours${b.repos_tours_s !== null ? `, repos ${dureeTexte(b.repos_tours_s)}` : ''}` : '';
}

export function blocExercicesVersTexte(bloc) {
  const b = normaliserBloc(bloc);
  const tours = detailTours(b);
  const titre = `Exercices${b.nom ? ` : ${b.nom}` : ''}${tours ? ` (${tours})` : ''}`;
  return [titre, ...b.exercices.map((e) => `${e.nom} : ${detailExercice(e)}`)].join('\n');
}

const LIGNE_TITRE = new RegExp(`^Exercices(?: : (.+?))?(?: \\((\\d+) tours(?:, repos (${DUREE}))?\\))?$`);
const LIGNE_EXERCICE = new RegExp(`^(.+) : (\\d+) x (?:(\\d+)|(${DUREE}))( par côté)?(?:, (\\d+(?:,\\d+)?) kg)?(?:, repos (${DUREE}))?$`);

// Lignes d'une section -> bloc, ou null si ce n'est pas un texte écrit par blocExercicesVersTexte.
export function texteVersBlocExercices([titre, ...lignes]) {
  const t = String(titre ?? '').match(LIGNE_TITRE);
  if (!t || !lignes.length) return null;
  const exercices = lignes.map((l) => {
    const m = l.match(LIGNE_EXERCICE);
    if (!m || (!m[3] && !m[4])) return null;
    return {
      nom: m[1], series: Number(m[2]), repetitions: m[3] ? Number(m[3]) : null, duree_s: m[4] ? lireDuree(m[4]) : null,
      charge_kg: m[6] ? Number(m[6].replace(',', '.')) : null, repos_s: lireDuree(m[7]), par_cote: Boolean(m[5]),
    };
  });
  if (exercices.includes(null)) return null;
  return { type: TYPE_EXERCICES, nom: t[1] ?? '', tours: t[2] ? Number(t[2]) : 1, repos_tours_s: lireDuree(t[3]), exercices };
}

// --- Durée estimée et plan ---

export function dureeBlocExercices_s(bloc) {
  const b = normaliserBloc(bloc);
  const tour = b.exercices.reduce((total, e) => {
    const effort = (e.duree_s ?? (e.repetitions ?? 0) * SECONDES_PAR_REPETITION) * (e.par_cote ? 2 : 1);
    return total + (e.series ?? 0) * (effort + (e.repos_s ?? (e.series > 1 ? REPOS_ESTIME_S : 0)));
  }, 0);
  return b.tours * tour + (b.tours - 1) * (b.repos_tours_s ?? 0);
}

// Surcharge ou allègement dans un plan (F-83) : seul le nombre de tours (circuit) ou de séries change ;
// répétitions, charge et repos restent ceux choisis.
export function surchargerBlocExercices(b, k) {
  const ajuster = (n) => Math.min(20, Math.max(1, Math.round(n * k)));
  if (b.tours > 1) return { ...b, tours: ajuster(b.tours) };
  return { ...b, exercices: b.exercices.map((e) => ({ ...e, series: ajuster(e.series) })) };
}

// --- Saisie ---

// "45" ou "45s" = secondes, "1:30", "1m30", "2m" ou "2min" ; null si vide, NaN si illisible.
export function lireDureeExercice(texte) {
  const t = String(texte ?? '').trim().toLowerCase().replace(/\s+/g, '');
  if (!t) return null;
  let m = t.match(/^(\d+)(?:s|sec)?$/);
  if (m) return Number(m[1]);
  m = t.match(/^(\d+)(?::|m|min|')([0-5]?\d)?s?$/);
  return m ? Number(m[1]) * 60 + Number(m[2] ?? 0) : NaN;
}

// Charge en kg, virgule acceptée ; null si vide, NaN si illisible.
export function lireCharge(texte) {
  const t = String(texte ?? '').trim().toLowerCase().replace(/\s*kg$/, '').replace(',', '.');
  if (!t) return null;
  return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : NaN;
}

export const chargeSaisie = (kg) => (kg > 0 ? kgTexte(kg) : '');
