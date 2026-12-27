// Import d'un plan préparé avec Claude (F-134, ENF-24). Données inventées.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  extraireJson, lireSport, lirePlanClaude, apercuImport, memeSeance, preparerSeances, blocsAvecIdentifiants, consigneClaude,
} from '../js/logique/import-plan.js';
import { validerBlocs, genererPlanBlocs } from '../js/logique/blocs.js';
import { validerSeance, blocsVersTexte, texteVersBlocs } from '../js/logique/seance.js';
import { REGLAGES_PAR_DEFAUT } from '../js/logique/plan.js';
import { versSeanceBibliotheque, convertirSeanceBibliotheque } from '../js/api/preparation.js';

const JOUR = '2026-12-22';
const exemple = () => ({
  objectif: { nom: 'Course inventée', date: '2027-02-07', sport: 'triathlon' },
  affutage: [60],
  seances: [
    { id: 'a', sport: 'Course', titre: 'Seuil', type: 'seuil', cible: 'ALLURE', etapes: [
      { type: 'ECHAUFFEMENT', duree_min: 15, zone: 2 },
      { type: 'répétitions', nombre: 5, effort: { duree_min: 4, zone: 'Z4' }, recup: { duree_s: 90, zone: 1 } },
      { type: 'RETOUR_CALME', duree_min: '10', zone: 1 }] },
    { id: 'b', sport: 'VELO', titre: 'Sortie', duree_min: 120, description: 'Tranquille' },
    { id: 'c', sport: 'REPOS', titre: 'Repos' },
    { id: 'd', sport: 'musculation', titre: 'Force', etapes: [{ type: 'EXERCICES', nom: 'Jambes', exercices: [{ nom: 'Squat', series: 4, repetitions: 10, charge_kg: 40, repos_s: 90 }] }] },
  ],
  blocs: [
    { nom: 'Base', semaines_travail: 3, semaines_coupure: 1, volume_coupure: 60, temps: { VELO: [120, 135] },
      semaine_type: [{ seance: 'a', jour: 'mardi', heure: '18h30' }, { seance: 'b', jour: 7 }, { seance: 'c', jour: 'Lundi' }, { seance: 'd', jour: 4, heure: '7:15' }] },
    { nom: 'Pic', semaines_travail: 1, semaine_type: [{ seance: 'a', jour: 3 }] },
  ],
});
const lire = (o) => lirePlanClaude(JSON.stringify(o), JOUR);

test('extraireJson : réponse entière, bloc de code, guillemets courbes, virgule en trop', () => {
  const p = { seances: [{ titre: 'a } "b" {' }], blocs: [] };
  assert.deepEqual(extraireJson(`Voici {ton} plan :\n\`\`\`json\n${JSON.stringify(p, null, 2)}\n\`\`\`\nBon courage !`).objet, p);
  assert.deepEqual(extraireJson('{ \u201cseances\u201d: [1, 2,], \u201cblocs\u201d: [], }').objet, { seances: [1, 2], blocs: [] });
  assert.match(extraireJson('').erreur, /Colle/);
  assert.match(extraireJson('bonjour').erreur, /Aucun plan/);
  assert.match(extraireJson('{"a": 1}').erreur, /format/);
  assert.match(extraireJson('{"seances": [{"titre": "x"').erreur, /coupé/);
  assert.match(extraireJson('x'.repeat(300001)).erreur, /trop long/);
});

test('lireSport : codes, libellés et noms courants', () => {
  assert.equal(lireSport('Vélo'), 'VELO');
  assert.equal(lireSport('course à pied'), 'CAP');
  assert.equal(lireSport('Renforcement'), 'RENFO');
  assert.equal(lireSport('constructor'), null);
  assert.equal(lireSport(undefined), null);
});

test('lirePlanClaude : plan complet converti au format de l\'appli', () => {
  const { plan, erreurs } = lire(exemple());
  assert.deepEqual(erreurs, []);
  assert.deepEqual(plan.objectif, { nom: 'Course inventée', date: '2027-02-07', sport: 'ENCHAINEMENT' });
  assert.deepEqual(plan.affutage, [60]);
  assert.equal(plan.seances[0].type_seance, 'Seuil');
  assert.deepEqual(plan.seances[0].blocs[1], { type: 'REPETITIONS', cible: 'PACE', repetitions: 5, effort: { duree_s: 240, zone: 4 }, recup: { duree_s: 90, zone: 1 } });
  assert.equal(plan.seances[1].duree_s, 7200);
  assert.equal(plan.seances[3].blocs[0].exercices[0].charge_kg, 40);
  assert.deepEqual(plan.blocs[0], {
    nom: 'Base', semaines: 4, coupures: 1, coupure_pct: 60, progression: 'VOLUME', temps: { VELO: [120, 135, 135] },
    emplacements: [{ seanceId: '0', jour: 2, heure: '18:30' }, { seanceId: '1', jour: 7, heure: null }, { seanceId: '2', jour: 1, heure: null }, { seanceId: '3', jour: 4, heure: '07:15' }],
  });
  assert.deepEqual(validerBlocs(plan.blocs), {});
  for (const s of plan.seances) assert.deepEqual(validerSeance({ ...s, date: JOUR, heure: null }), {}, s.titre);
  // le texte envoyé (montre) se relit à l'identique
  for (const s of plan.seances.filter((x) => x.blocs)) assert.deepEqual(texteVersBlocs(blocsVersTexte(s.blocs, s.sport)), s.blocs);
});

test('lirePlanClaude : les erreurs sont nommées et empêchent l\'import', () => {
  const p = exemple();
  p.seances[0].etapes[1].effort = {};
  p.seances[1].sport = 'curling';
  p.blocs[0].semaine_type[2].jour = 9;
  p.blocs[1].semaine_type[0].seance = 'zzz';
  p.objectif.date = '2027-02-31';
  const { plan, erreurs } = lire(p);
  assert.equal(plan, null);
  for (const motif of [/"Seuil" : une étape/, /curling/, /jour illisible/, /"zzz"/, /date attendue/]) assert.ok(erreurs.some((e) => motif.test(e)), String(motif));
  assert.match(lire({ ...exemple(), objectif: { ...exemple().objectif, date: '2026-01-01' } }).erreurs[0], /passée/);
  assert.match(lire({ seances: [], blocs: [] }).erreurs[0], /aucune séance/);
  assert.match(lire({ ...exemple(), affutage: [5] }).erreurs[0], /Affûtage/);
  const doubles = exemple(); doubles.seances[1].id = 'a';
  assert.match(lire(doubles).erreurs.join(), /même id : a/);
  const renfo = exemple(); renfo.seances[3].etapes[0].exercices[0].duree_s = 30; // répétitions et durée à la fois
  assert.ok(lire(renfo).erreurs.some((e) => /"Force"/.test(e)));
  // valeurs inattendues : pas d'exception
  for (const x of [null, 3, 'a', [], {}]) assert.equal(lire({ seances: [x], blocs: [x], objectif: x, affutage: x }).plan, null);
});

test('apercuImport : semaines, début, plan trop long ou trop court', () => {
  const { plan } = lire(exemple()); // 4 + 1 + 1 d'affûtage = 6 semaines, dernière du 01/02/2027
  const a = (date, sport = 'CAP') => apercuImport(plan, { reglages: REGLAGES_PAR_DEFAUT, objectif: date && { nom: 'x', date, sport }, aujourdhui: JOUR });
  assert.equal(a('2027-02-07').vue.semaines.length, 6);
  assert.deepEqual([a('2027-02-07').debut, a('2027-02-07').passees, a('2027-02-07').libres], ['2026-12-28', 0, 0]);
  assert.equal(a('2027-01-31').passees, 1);
  assert.equal(a('2027-02-21').libres, 2);
  assert.equal(a(null).debut, null);
  assert.equal(a('2027-02-07', 'AUTRE').vue.semaines.length, 5); // sans course : pas d'affûtage (F-164)
  const sans = exemple(); sans.objectif.sport = 'AUTRE';
  assert.equal(lire(sans).plan.affutage, null);
});

test('enregistrement : séance identique réutilisée, titre pris numéroté, blocs reliés, plan calculable', () => {
  const { plan } = lire(exemple());
  const versCorps = (s) => versSeanceBibliotheque(s, 1);
  const existantes = plan.seances.slice(0, 2).map((s, i) => convertirSeanceBibliotheque({ id: 50 + i, moving_time: 99, ...versCorps(s) }));
  existantes[1].duree_s = 3600; // même titre, autre contenu
  const faites = preparerSeances(plan.seances, existantes, versCorps);
  assert.deepEqual(faites.map((x) => x.id), ['50', null, null, null]);
  assert.equal(faites[1].seance.titre, 'Sortie (2)');
  assert.equal(preparerSeances([plan.seances[0]], [{ ...existantes[0], retiree: true }], versCorps)[0].id, null);
  assert.equal(memeSeance({ name: 'a', folder_id: 1 }, { name: 'a', folder_id: 2 }), true);
  const ids = ['50', '61', '62', '63'];
  const blocs = blocsAvecIdentifiants(plan.blocs, ids);
  assert.deepEqual(blocs[0].emplacements.map((e) => e.seanceId), ids);
  assert.equal(plan.blocs[0].emplacements[0].seanceId, '0'); // entrée non modifiée
  const semaines = genererPlanBlocs({ seances: plan.seances.map((s, i) => ({ ...s, id: ids[i] })), blocs, reglages: { ...REGLAGES_PAR_DEFAUT, affutage: plan.affutage }, dateCourse: plan.objectif.date, objectifId: 'x' });
  assert.equal(semaines.length, 6);
  assert.equal(semaines[1].seances.find((s) => s.titre === 'Sortie S2').duree_s, 135 * 60);
});

test('consigneClaude : son exemple est un plan valide, l\'objectif est rappelé', () => {
  const texte = consigneClaude({ aujourdhui: JOUR, objectif: { nom: 'Course inventée', date: '2027-02-07', sport: 'ENCHAINEMENT' } });
  assert.match(texte, /il y a 6 semaines/);
  assert.match(texte, /2026-12-28/);
  const { plan, erreurs } = lirePlanClaude(texte, JOUR);
  assert.deepEqual(erreurs, []);
  assert.ok(plan.seances.some((s) => s.sport === 'RENFO' && s.blocs[0].type === 'EXERCICES'));
  assert.doesNotMatch(consigneClaude({ aujourdhui: JOUR }), /Mon objectif dans l'appli/);
});

test('F-137 : consignes des séances à étapes et d\'exercices gardées jusqu\'à la bibliothèque', () => {
  const p = exemple();
  p.seances[0].description = 'À 200 W inventés, récup trottée.';
  p.seances[3].description = 'Descente lente.';
  const { plan, erreurs } = lire(p);
  assert.deepEqual(erreurs, []);
  for (const i of [0, 3]) {
    const relue = convertirSeanceBibliotheque({ id: 1, ...versSeanceBibliotheque(plan.seances[i], 9) });
    assert.equal(relue.description, p.seances[i].description);
    assert.deepEqual(relue.blocs, plan.seances[i].blocs);
  }
});

test('F-137 : 150 séances différentes acceptées, pas 251', () => {
  const avec = (n) => {
    const p = exemple();
    p.seances.push(...Array.from({ length: n - 4 }, (_, i) => ({ id: `x${i}`, sport: 'CAP', titre: `Footing ${i}`, duree_min: 30 })));
    return lire(p);
  };
  assert.deepEqual(avec(150).erreurs, []);
  assert.match(avec(251).erreurs[0], /Trop de séances/);
});
