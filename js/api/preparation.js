// Préparation (F-81, F-82, F-88, ENF-05) rangée dans la bibliothèque Intervals.icu, sans passer par le site :
// un dossier simple (FOLDER) "Mes séances" contient les séances de bibliothèque ; les blocs (emplacements des
// séances) et les réglages sont écrits dans la description du dossier (conception 2026-11-24, approche A).
// Ancien format (semaine type unique, avant D-22) : jour et heure dans les étiquettes, réglages en clair ; il est lu
// pour la migration (logique/blocs.js, migrerAncienFormat).
// Endpoints vérifiés dans la spécification OpenAPI (https://intervals.icu/api/v1/docs) :
//   GET  /api/v1/athlete/{id}/folders                 -> Folder[]   (id, type, name, description)
//   POST /api/v1/athlete/{id}/folders                 (CreateFolderDTO : type, name, description) -> Folder
//   PUT  /api/v1/athlete/{id}/folders/{folderId}      (Folder) -> Folder
//   GET  /api/v1/athlete/{id}/workouts                -> Workout[]  (id, name, type, description, moving_time, distance, folder_id, tags)
//   GET, PUT, DELETE /api/v1/athlete/{id}/workouts/{workoutId} ; POST /api/v1/athlete/{id}/workouts (WorkoutEx)

import { requeteAuthentifiee, creerAvecReprise, pauseEntreRequetes } from './client.js';
import { lireCache, ecrireCache, supprimerCachePrefixe } from '../cache/stockage.js';
import { sportDepuisType, sport } from '../logique/sports.js';
import { contenuVersTexte, texteVersContenu, sportVersType, dureeTotaleBlocs } from '../logique/seance.js';
import { estSeanceExercices } from '../logique/renforcement.js';
import { REGLAGES_ANCIENS_PAR_DEFAUT, REGLAGES_PAR_DEFAUT } from '../logique/plan.js';
import { estPerime } from '../logique/activites.js';
import { utilisationsSeance, retireesInutilisees, remplacerSeance, verifierPosition, titreVariante } from '../logique/blocs.js';
import { BLOC_PAR_DEFAUT, ORDRE_SPORTS, PROGRESSIONS } from '../logique/progression.js';
import { preparerSeances, blocsAvecIdentifiants } from '../logique/import-plan.js';
import { typeVersEtiquette, typeDepuisEtiquettes } from '../logique/types-seance.js';

export const NOM_DOSSIER = 'Mes séances (appli triathlon)';
export const ANCIEN_NOM = 'Semaine type (appli triathlon)';
export const ENTETE_PREPARATION = "Préparation gérée par l'appli triathlon (ne pas modifier) :";
const ETIQUETTE = 'semaine-type';
// D-27 : séance supprimée de Mes séances mais encore utilisée dans un bloc (cachée de la liste, gardée pour le plan).
export const ETIQUETTE_RETIREE = 'retiree';

const ou = (v) => (v === undefined ? null : v);

// --- Ancien format : réglages <-> texte de la description du dossier ---

const ENTETE = "Réglages du plan (gérés par l'appli) : ";

export function reglagesVersTexte(r) {
  return `${ENTETE}hausse ${r.hausse} ; semaines ${r.semainesHausse} ; coupure ${r.coupure} ; `
    + `affûtage ${r.affutage.length ? r.affutage.join('/') : 'aucun'} ; `
    + `plafond ${r.plafond_h ? `${r.plafond_h} h` : 'aucun'} ; début ${r.debut ?? 'aucun'}`
    + (r.debut && r.objectifDebut ? ` (objectif ${r.objectifDebut})` : '');
}

// Texte -> réglages ; un texte illisible (modifié à la main) redonne les réglages par défaut.
export function texteVersReglages(texte) {
  const m = String(texte ?? '').match(
    /hausse (\d+) ; semaines (\d+) ; coupure (\d+) ; affûtage ([\d/]+|aucun) ; plafond (?:([\d.]+) h|aucun) ; début (\d{4}-\d{2}-\d{2}|aucun)(?: \(objectif ([^)]+)\))?/,
  );
  if (!m) return { ...REGLAGES_ANCIENS_PAR_DEFAUT, affutage: [...REGLAGES_ANCIENS_PAR_DEFAUT.affutage] };
  return {
    hausse: Number(m[1]),
    semainesHausse: Number(m[2]),
    coupure: Number(m[3]),
    affutage: m[4] === 'aucun' ? [] : m[4].split('/').map(Number),
    plafond_h: m[5] ? Number(m[5]) : null,
    debut: m[6] === 'aucun' ? null : m[6],
    objectifDebut: m[6] !== 'aucun' && m[7] ? m[7] : null,
  };
}

// --- Nouveau format : préparation <-> description du dossier (F-88) ---

// { reglages, blocs } -> en-tête + JSON compact (emplacements en triplets [séance, jour, heure]).
// Version 3 dès qu'un bloc est réglé à la main (D-59 : coupures, coupure_pct, progression, t = temps par sport) : une
// ancienne version de l'appli la refuse au lieu d'effacer ces réglages en la réécrivant. Version 4, pour la même raison,
// dès qu'une séance a un horaire propre à une semaine (F-136) : 4e valeur { lundi: [jour, heure] }, ou 0 si elle en est retirée.
const aDesSemaines = (b) => b.emplacements.some((e) => e.semaines);
const semainesVersTexte = (semaines) => Object.fromEntries(Object.entries(semaines).map(([l, x]) => [l, x.retiree ? 0 : [x.jour, x.heure ?? null]]));
function texteVersSemaines(d) {
  const semaines = Object.fromEntries(Object.entries(d ?? {}).filter(([l]) => /^\d{4}-\d{2}-\d{2}$/.test(l))
    .map(([l, x]) => [l, x === 0 ? { retiree: true } : { jour: x[0], heure: x[1] ?? null }]));
  return Object.keys(semaines).length ? { semaines } : {};
}
export function preparationVersTexte({ reglages, blocs }) {
  const { hausse, coupure, affutage, plafond_h } = reglages;
  return `${ENTETE_PREPARATION}\n${JSON.stringify({
    v: blocs.some(aDesSemaines) ? 4 : blocs.some((b) => b.temps) ? 3 : 2,
    reglages: { hausse, coupure, affutage, plafond_h },
    blocs: blocs.map(({ nom, semaines, coupure: c, coupures, coupure_pct, progression, temps, emplacements }) => ({
      nom, semaines, coupure: c, ...(temps ? { coupures, coupure_pct, progression, t: temps } : {}), p: emplacements.map((e) => [e.seanceId, e.jour, e.heure ?? null, ...(e.semaines ? [semainesVersTexte(e.semaines)] : [])]),
    })),
  })}`;
}

// Description -> { reglages, blocs } (nouveau format), { ancien: réglages } (ancien format ou description vide)
// ou { illisible: true } (en-tête présent mais données illisibles : rien ne doit être écrit, revue 3).
export function texteVersPreparation(texte) {
  const t = String(texte ?? '');
  const i = t.indexOf(ENTETE_PREPARATION);
  if (i === -1) return { ancien: texteVersReglages(t) };
  try {
    const d = JSON.parse(t.slice(i + ENTETE_PREPARATION.length));
    if (![2, 3, 4].includes(d.v) || !Array.isArray(d.blocs)) return { illisible: true };
    const blocs = d.blocs.map((b) => {
      const bloc = {
        nom: String(b.nom ?? ''),
        semaines: b.semaines,
        emplacements: (b.p ?? []).map(([seanceId, jour, heure, semaines]) => ({ seanceId: String(seanceId), jour, heure: heure ?? null, ...texteVersSemaines(semaines) })),
      };
      if (typeof b.coupure === 'boolean') bloc.coupure = b.coupure;
      if (b.t && typeof b.t === 'object') { // D-59
        Object.assign(bloc, {
          coupures: b.coupures ?? 0,
          coupure_pct: b.coupure_pct ?? BLOC_PAR_DEFAUT.coupure_pct,
          progression: PROGRESSIONS.includes(b.progression) ? b.progression : BLOC_PAR_DEFAUT.progression,
          temps: Object.fromEntries(ORDRE_SPORTS.filter((s) => Array.isArray(b.t[s])).map((s) => [s, b.t[s].map((m) => Number(m) || 0)])),
        });
      }
      return bloc;
    });
    const r = d.reglages ?? {};
    const reglages = { ...REGLAGES_PAR_DEFAUT, affutage: [...REGLAGES_PAR_DEFAUT.affutage] };
    for (const cle of Object.keys(reglages)) if (r[cle] !== undefined) reglages[cle] = r[cle];
    return { reglages, blocs };
  } catch {
    return { illisible: true };
  }
}

// Erreur d'écriture : description du dossier illisible (revue 3), ou préparation encore à l'ancien format, pas
// encore migrée (revue finale I-1 : une écriture ne doit pas effacer l'ancienne semaine type).
const MESSAGES_PREPARATION = {
  ILLISIBLE: "La préparation enregistrée est illisible. Rien n'a été modifié.",
  TROP_LONG: "Ton plan est trop long pour être enregistré en entier. Tes blocs d'avant ont été remis.",
  MIGRATION: "Ta semaine type n'a pas encore été convertie en blocs. Rouvre l'écran Objectif avec du réseau, puis recommence.",
};
export class ErreurPreparation extends Error {
  constructor(type = 'ILLISIBLE') {
    super(MESSAGES_PREPARATION[type]);
    this.type = type;
  }
}

// Corps du dossier après modification de la préparation relue (revue 4) ; transformer reçoit
// { reglages, blocs, seances, ancienFormat } et renvoie { reglages, blocs }. Tant que la préparation est à l'ancien
// format, seule la migration peut l'écrire (options.migration).
export function corpsDossier(relue, transformer, { migration = false } = {}) {
  if (relue.illisible) throw new ErreurPreparation('ILLISIBLE');
  if (relue.ancienFormat && !migration) throw new ErreurPreparation('MIGRATION');
  const { reglages, blocs } = transformer({ reglages: relue.reglages, blocs: relue.blocs, seances: relue.seances, ancienFormat: relue.ancienFormat });
  return { name: NOM_DOSSIER, description: preparationVersTexte({ reglages, blocs }) };
}

// --- Séance de la bibliothèque <-> Workout ---

// Séance de la bibliothèque -> corps WorkoutEx ; le jour et l'heure sont ceux des emplacements dans les blocs,
// plus dans les étiquettes (F-88).
export function versSeanceBibliotheque(s, folderId) {
  const tags = s.retiree ? [ETIQUETTE, ETIQUETTE_RETIREE] : [ETIQUETTE];
  if (s.sport === 'REPOS') {
    return { name: s.titre || 'Repos', type: 'Other', folder_id: folderId, tags: [...tags, 'repos'], description: s.description ?? '' };
  }
  const etiquetteType = typeVersEtiquette(s.type_seance); // D-25 : type de séance de la banque
  const corps = { name: s.titre, type: sportVersType(s.sport), folder_id: folderId, tags: etiquetteType ? [...tags, etiquetteType] : tags };
  if (s.blocs?.length) {
    // F-160 : une séance d'exercices n'a pas d'étapes pour Intervals.icu, sa durée estimée est envoyée.
    return { ...corps, description: contenuVersTexte(s), ...(estSeanceExercices(s) ? { moving_time: dureeTotaleBlocs(s.blocs) } : {}) };
  }
  corps.description = s.description ?? '';
  if (s.duree_s) corps.moving_time = s.duree_s;
  if (s.distance_m) corps.distance = s.distance_m;
  return corps;
}

// Workout (Intervals.icu) -> séance de la bibliothèque ; jour et heure lus dans les étiquettes de l'ancien format
// ("jour-N", 1 par défaut ; "heure-hh:mm"), utiles seulement à la migration.
export function convertirSeanceBibliotheque(brut) {
  const tags = brut.tags ?? [];
  const jour = Number(tags.find((t) => /^jour-[1-7]$/.test(t))?.slice(5) ?? 1);
  const heure = tags.find((t) => /^heure-([01]\d|2[0-3]):[0-5]\d$/.test(t))?.slice(6) ?? null;
  const retiree = tags.includes(ETIQUETTE_RETIREE) ? { retiree: true } : {}; // D-27
  if (tags.includes('repos')) {
    return { ...retiree, id: String(brut.id), jour, heure, sport: 'REPOS', titre: brut.name || 'Repos', duree_s: null, distance_m: null, description: brut.description ?? '', blocs: null };
  }
  const code = sportDepuisType(brut.type);
  const { blocs, description } = texteVersContenu(brut.description); // F-137 : consignes à part
  const type = typeDepuisEtiquettes(tags); // D-25
  return {
    ...retiree,
    ...(type ? { type_seance: type } : {}),
    id: String(brut.id),
    jour,
    heure,
    sport: code,
    titre: brut.name || sport(code).libelle,
    duree_s: ou(brut.moving_time),
    distance_m: ou(brut.distance),
    description,
    blocs,
  };
}

// --- Lecture et écriture ---

// Préparation : { dossierId, seances, reglages, blocs, ancienFormat, illisible }. blocs null si ancien format
// (ancienFormat = { reglages }) ou illisible. Cache de 5 min (ENF-11) vidé à chaque écriture ; hors ligne, le cache fait foi.
export async function lirePreparation({ forcer = false } = {}) {
  const cache = await lireCache('preparation');
  if (cache && !forcer && !estPerime(cache.charge_le)) return cache.donnees;
  let dossiers;
  try {
    dossiers = (await requeteAuthentifiee('/athlete/0/folders')) ?? [];
  } catch (e) {
    if (cache && e.type === 'RESEAU') return cache.donnees;
    throw e;
  }
  const dossier = dossiers.find((d) => d.type === 'FOLDER' && d.name === NOM_DOSSIER)
    ?? dossiers.find((d) => d.type === 'FOLDER' && d.name === ANCIEN_NOM);
  let donnees = { dossierId: null, seances: [], reglages: { ...REGLAGES_PAR_DEFAUT }, blocs: [], ancienFormat: null, illisible: false };
  if (dossier) {
    const seances = ((await requeteAuthentifiee('/athlete/0/workouts')) ?? [])
      .filter((w) => w.folder_id === dossier.id && (w.tags ?? []).includes(ETIQUETTE))
      .map(convertirSeanceBibliotheque);
    const lu = texteVersPreparation(dossier.description);
    donnees = {
      dossierId: dossier.id,
      seances,
      reglages: lu.reglages ?? lu.ancien ?? { ...REGLAGES_PAR_DEFAUT },
      blocs: lu.blocs ?? null,
      ancienFormat: lu.ancien ? { reglages: lu.ancien } : null,
      illisible: Boolean(lu.illisible),
    };
  }
  await ecrireCache('preparation', donnees);
  return donnees;
}

async function invaliderCaches() {
  await supprimerCachePrefixe('preparation');
  await supprimerCachePrefixe('bibliotheque');
}

// Modifie la préparation (blocs, réglages, migration) : relecture forcée, transformation, écriture du dossier
// (créé s'il n'existe pas). Une préparation illisible n'est jamais réécrite (revue 3, revue 4). Renvoie le dossier.
export async function modifierPreparation(transformer, options = {}) {
  const relue = await lirePreparation({ forcer: true });
  const corps = corpsDossier(relue, transformer, options);
  const dossier = relue.dossierId
    ? await requeteAuthentifiee(`/athlete/0/folders/${encodeURIComponent(relue.dossierId)}`, null, { methode: 'PUT', corps })
    : await requeteAuthentifiee('/athlete/0/folders', null, { methode: 'POST', corps: { type: 'FOLDER', ...corps } });
  // F-137 : un texte raccourci par le serveur rendrait la préparation illisible ; l'ancienne est alors remise.
  if (typeof dossier?.description === 'string' && texteVersPreparation(dossier.description).illisible) {
    await requeteAuthentifiee(`/athlete/0/folders/${encodeURIComponent(dossier.id)}`, null, {
      methode: 'PUT', corps: { name: NOM_DOSSIER, description: preparationVersTexte({ reglages: relue.reglages, blocs: relue.blocs ?? [] }) },
    });
    await invaliderCaches();
    throw new ErreurPreparation('TROP_LONG');
  }
  await effacerRetireesInutilisees(relue.seances, texteVersPreparation(corps.description).blocs);
  await invaliderCaches();
  return dossier;
}

// D-27 : une séance retirée de Mes séances est effacée de la bibliothèque dès qu'aucun bloc ne l'utilise plus.
// Un échec n'empêche pas l'écriture des blocs (elle sera réessayée à la prochaine modification).
async function effacerRetireesInutilisees(seances, blocs) {
  for (const s of retireesInutilisees(seances ?? [], blocs ?? [])) {
    try {
      await requeteAuthentifiee(`/athlete/0/workouts/${encodeURIComponent(s.id)}`, null, { methode: 'DELETE' });
    } catch { /* réessayé plus tard */ }
  }
}

// Identifiant du dossier, créé vide s'il n'existe pas encore (relecture forcée, revue I-5). Une séance existante ne
// se réécrit pas avant la migration : ses étiquettes de jour et d'heure seraient perdues (revue finale I-1).
async function dossierId(seanceExistante = false) {
  const { dossierId: id, ancienFormat } = await lirePreparation({ forcer: true });
  if (ancienFormat && seanceExistante) throw new ErreurPreparation('MIGRATION');
  if (id) return id;
  const dossier = await modifierPreparation((p) => ({ reglages: p.reglages, blocs: p.blocs ?? [] }));
  return dossier.id;
}

export async function lireSeanceBibliotheque(id) {
  return convertirSeanceBibliotheque(await requeteAuthentifiee(`/athlete/0/workouts/${encodeURIComponent(id)}`));
}

// Création ou modification d'une séance de la bibliothèque ; renvoie la séance enregistrée.
export async function enregistrerSeanceBibliotheque(s) {
  const corps = versSeanceBibliotheque(s, await dossierId(Boolean(s.id)));
  // Une durée ou une distance effacée part à null, sinon Intervals.icu garderait l'ancienne (D-77).
  if (s.id && s.sport !== 'REPOS' && !s.blocs?.length) Object.assign(corps, { moving_time: s.duree_s || null, distance: s.distance_m || null });
  const brut = s.id
    ? await requeteAuthentifiee(`/athlete/0/workouts/${encodeURIComponent(s.id)}`, null, { methode: 'PUT', corps })
    : await requeteAuthentifiee('/athlete/0/workouts', null, { methode: 'POST', corps });
  await invaliderCaches();
  return convertirSeanceBibliotheque(brut);
}

// Suppression (D-27, remplace la conception 5.1) : une séance encore utilisée dans un bloc n'est pas effacée, elle est
// seulement retirée de Mes séances (étiquette "retiree") et reste dans les blocs et le plan ; sinon elle est effacée.
export async function supprimerSeanceBibliotheque(id) {
  const relue = await lirePreparation({ forcer: true });
  if (relue.illisible) throw new ErreurPreparation();
  if (relue.ancienFormat) throw new ErreurPreparation('MIGRATION');
  if (utilisationsSeance(relue.blocs ?? [], id) > 0) {
    const seance = relue.seances.find((s) => String(s.id) === String(id)) ?? await lireSeanceBibliotheque(id);
    const corps = versSeanceBibliotheque({ ...seance, retiree: true }, relue.dossierId);
    await requeteAuthentifiee(`/athlete/0/workouts/${encodeURIComponent(id)}`, null, { methode: 'PUT', corps });
  } else {
    await requeteAuthentifiee(`/athlete/0/workouts/${encodeURIComponent(id)}`, null, { methode: 'DELETE' });
  }
  await invaliderCaches();
}

// D-27 : modification d'une séance pour une seule case (n) ou pour tout un bloc (n = null) : une variante est créée
// dans Mes séances (titre numéroté si le nom existe déjà), puis elle remplace la séance d'origine à cet endroit.
// Le bloc et la case doivent être toujours les mêmes dans la préparation relue (revue finale I-2).
// Renvoie la variante enregistrée.
export async function enregistrerVariante(seance, { idOrigine, indexBloc, nomBloc, n = null }) {
  const relue = await lirePreparation({ forcer: true });
  verifierPosition(relue.blocs, indexBloc, nomBloc, n, n === null ? null : idOrigine);
  const { id, retiree, ...copie } = seance;
  const titre = titreVariante(copie.titre, relue.seances.map((s) => s.titre));
  const variante = await enregistrerSeanceBibliotheque({ ...copie, titre });
  await modifierPreparation((p) => {
    verifierPosition(p.blocs, indexBloc, nomBloc, n, n === null ? null : idOrigine);
    return { reglages: p.reglages, blocs: remplacerSeance(p.blocs, indexBloc, n, idOrigine, variante.id) };
  });
  return variante;
}

// F-132 : importe une séance depuis un fichier (.zwo, .mrc, .erg, .fit) dans Mes séances. Intervals.icu convertit le
// fichier (POST /api/v1/athlete/{id}/workouts : filename et file_contents ou file_contents_base64, spécification
// OpenAPI, schéma WorkoutEx) ; la séance est rangée dans le dossier Mes séances avec l'étiquette de l'appli.
// fichier : sortie de preparerImport (logique/import-seance.js). Renvoie la séance créée.
export async function importerSeance(fichier) {
  const folderId = await dossierId(false);
  const brut = await requeteAuthentifiee('/athlete/0/workouts', null, {
    methode: 'POST', corps: { ...fichier, folder_id: folderId, tags: [ETIQUETTE] },
  });
  await invaliderCaches();
  return convertirSeanceBibliotheque(brut ?? {});
}

// F-134 : enregistre un plan préparé avec Claude (sortie de lirePlanClaude, logique/import-plan.js) : les séances une à une
// dans Mes séances (petite pause entre deux envois, D-49), puis les blocs en une écriture. Une séance déjà présente à
// l'identique est réutilisée : un import interrompu peut être repris sans doublon, et les blocs ne changent qu'à la fin.
// ajouter : blocs mis à la suite des blocs actuels au lieu de les remplacer (l'affûtage actuel est alors gardé).
export async function importerPreparation(plan, { ajouter = false } = {}, surProgression = () => {}) {
  const folderId = await dossierId(true);
  const relue = await lirePreparation({ forcer: true });
  if (relue.illisible) throw new ErreurPreparation();
  const aFaire = preparerSeances(plan.seances, relue.seances, (s) => versSeanceBibliotheque(s, folderId));
  const total = aFaire.filter((x) => !x.id).length;
  const ids = [];
  let fait = 0;
  surProgression(0, total);
  try {
    for (const { seance, id } of aFaire) {
      if (id) { ids.push(id); continue; }
      if (fait) await pauseEntreRequetes();
      const brut = await creerAvecReprise('/athlete/0/workouts', versSeanceBibliotheque(seance, folderId));
      ids.push(String(brut.id));
      fait += 1;
      surProgression(fait, total);
    }
  } finally {
    await invaliderCaches();
  }
  const blocs = blocsAvecIdentifiants(plan.blocs, ids);
  await modifierPreparation((p) => ({
    reglages: !ajouter && plan.affutage ? { ...p.reglages, affutage: plan.affutage } : p.reglages,
    blocs: ajouter ? [...(p.blocs ?? []), ...blocs] : blocs,
  }));
  return { creees: total, reprises: aFaire.length - total };
}
