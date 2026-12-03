// Montée en charge du bloc (F-84, D-54) : temps par zone, semaines du bloc, géométrie du graphique.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tempsParZone, semainesDuBloc, geometrieMonteeCharge, ZONES_CHARGE } from '../js/logique/montee-charge.js';

const seuil = {
  sport: 'CAP', titre: 'Seuil',
  blocs: [
    { type: 'ETAPE', etape: { duree_s: 900, zone: 2 } },
    { type: 'REPETITIONS', repetitions: 3, effort: { duree_s: 600, zone: 4 }, recup: { duree_s: 120, zone: 1 } },
    { type: 'ETAPE', etape: { duree_s: 600, zone: 1 } },
  ],
};
const simple = { sport: 'VELO', titre: 'Sortie', duree_s: 3600, blocs: [] };
const repos = { sport: 'REPOS', titre: 'Repos' };
const distance = { sport: 'NATATION', titre: 'Nage', blocs: [{ type: 'ETAPE', etape: { distance_m: 1000, zone: 6 } }] };

test('temps par zone : répétitions dépliées, séance simple sans zone, repos ignoré', () => {
  const z = tempsParZone([seuil, simple, repos], {});
  assert.deepEqual(z, { Z1: 960, Z2: 900, Z3: 0, Z4: 1800, Z5: 0, sans: 3600 });
});

test('temps par zone : distance convertie avec l\'allure seuil, zone au-delà de 5 comptée en Z5', () => {
  assert.equal(tempsParZone([distance], { NATATION: 1.25 }).Z5, 800);
  assert.equal(tempsParZone([], {}).Z1, 0);
  assert.deepEqual(Object.keys(tempsParZone(null)), ZONES_CHARGE);
});

test('semaines du bloc : hausses et coupure du bloc demandé seulement, rang relatif', () => {
  const plan = [
    { bloc: 0, type: 'HAUSSE', lundi: '2026-12-07', pct: 100, seances: [seuil] },
    { bloc: 0, type: 'COUPURE', lundi: '2026-12-14', pct: 70, seances: [simple] },
    { bloc: 1, type: 'HAUSSE', lundi: '2026-12-21', pct: 110, seances: [seuil, simple] },
    { bloc: 1, type: 'HAUSSE', lundi: '2026-12-28', pct: 118, seances: [seuil, seuil] },
    { bloc: 1, type: 'AFFUTAGE', lundi: '2027-01-04', pct: 80, seances: [seuil] },
  ];
  const s = semainesDuBloc({ plan, indexBloc: 1 });
  assert.deepEqual(s.map((x) => [x.rang, x.lundi, x.pct]), [[1, '2026-12-21', 110], [2, '2026-12-28', 118]]);
  assert.equal(s[0].volume_s, 3660 + 3600);
  assert.equal(s[1].zones.Z4, 3600);
});

test('semaines du bloc sans plan : la grille seule, à 100 %', () => {
  const s = semainesDuBloc({ plan: [], indexBloc: 0, grille: [simple] });
  assert.equal(s.length, 1);
  assert.equal(s[0].lundi, null);
  assert.equal(s[0].pct, 100);
  assert.equal(s[0].volume_s, 3600);
});

test('géométrie : la semaine la plus chargée remplit la hauteur utile, zones empilées de Z1 vers le haut', () => {
  const semaines = [
    { volume_s: 3600, zones: { Z1: 1800, Z2: 1800, Z3: 0, Z4: 0, Z5: 0, sans: 0 } },
    { volume_s: 7200, zones: { Z1: 3600, Z2: 0, Z3: 0, Z4: 3600, Z5: 0, sans: 0 } },
  ];
  const g = geometrieMonteeCharge(semaines, { largeur: 200, hauteur: 140, haut: 20, bas: 20 });
  assert.equal(g.colonnes.length, 2);
  const [a, b] = g.colonnes;
  assert.deepEqual(a.segments.map((x) => x.zone), ['Z1', 'Z2']);
  assert.deepEqual(b.segments.map((x) => [x.zone, x.y, x.hauteur]), [['Z1', 70, 50], ['Z4', 20, 50]]);
  assert.equal(b.point.y, 20);
  assert.equal(a.point.y, 70);
  assert.equal(g.courbe, `${a.point.x},70 ${b.point.x},20`);
});

test('géométrie : semaines vides sans division par zéro', () => {
  const g = geometrieMonteeCharge([{ volume_s: 0, zones: Object.fromEntries(ZONES_CHARGE.map((z) => [z, 0])) }]);
  assert.equal(g.colonnes[0].segments.length, 0);
  assert.ok(Number.isFinite(g.colonnes[0].point.y));
});
