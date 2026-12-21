// Tests des calendriers suivis par un lien et du relais (F-154). Adresses inventées, réseau simulé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import relais from '../relais/worker.js';
import { lireLienCalendrier, nomDepuisLien, aRafraichir } from '../js/logique/lien-calendrier.js';
import { ADRESSE_RELAIS } from '../js/api/relais.js';

const ORIGINE = 'https://quentinmonnier04.github.io';
const NANTES = 'https://edt.univ-nantes.fr/sciences/g123.ics';
const GOOGLE = 'https://calendar.google.com/calendar/ical/moi%40exemple.fr/private-abc123/basic.ics';

// Appelle le relais avec un réseau simulé ; renvoie la réponse et les requêtes parties vers l'extérieur.
async function appeler(corps, { origine = ORIGINE, methode = 'POST', reponse = new Response('BEGIN:VCALENDAR') } = {}) {
  const vrai = globalThis.fetch;
  const parties = [];
  globalThis.fetch = async (adresse, options) => { parties.push({ adresse, options }); return reponse; };
  try {
    const r = await relais.fetch(new Request('https://relais.exemple/', {
      method: methode, headers: origine ? { Origin: origine } : {}, body: methode === 'POST' ? corps : undefined,
    }));
    return { r, parties };
  } finally { globalThis.fetch = vrai; }
}

test('relais : rend les calendriers de Nantes et de Google à l\'appli', async () => {
  for (const lien of [NANTES, GOOGLE]) {
    const { r, parties } = await appeler(lien);
    assert.equal(r.status, 200);
    assert.equal(await r.text(), 'BEGIN:VCALENDAR');
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), ORIGINE);
    assert.equal(parties[0].adresse, lien);
    assert.equal(parties[0].options.redirect, 'manual');
  }
});

test('relais : identifiants de la composante envoyés en en-tête, pas dans l\'adresse', async () => {
  const { parties } = await appeler('https://nom:mot@edt.univ-nantes.fr/sciences/g123.ics');
  assert.equal(parties[0].adresse, NANTES);
  assert.equal(parties[0].options.headers.Authorization, `Basic ${btoa('nom:mot')}`);
});

test('relais : tout le reste est refusé sans requête', async () => {
  const refuses = ['https://exemple.fr/g123.ics', 'http://edt.univ-nantes.fr/sciences/g123.ics', 'https://edt.univ-nantes.fr:8443/sciences/g123.ics',
    'https://edt.univ-nantes.fr/sciences/finder.xml', 'https://edt.univ-nantes.fr.exemple.fr/sciences/g123.ics', 'https://edt.univ-nantes.fr@exemple.fr/sciences/g1.ics',
    'https://calendar.google.com/calendar/u/0/r', 'constructor', '', `${NANTES}${'x'.repeat(1000)}`, 'https://%E0%A4%A@edt.univ-nantes.fr/sciences/g123.ics'];
  for (const adresse of refuses) {
    const { r, parties } = await appeler(adresse);
    assert.equal(r.status, 400, adresse);
    assert.equal(parties.length, 0, adresse);
  }
  for (const origine of [null, 'https://exemple.fr']) assert.equal((await appeler(NANTES, { origine })).r.status, 403);
  assert.equal((await appeler(null, { methode: 'GET' })).r.status, 405);
});

test('relais : redirection, calendrier protégé ou trop lourd', async () => {
  assert.equal((await appeler(NANTES, { reponse: new Response(null, { status: 302, headers: { Location: 'https://exemple.fr' } }) })).r.status, 502);
  assert.equal((await appeler(NANTES, { reponse: new Response('', { status: 401 }) })).r.status, 404);
  assert.equal((await appeler(NANTES, { reponse: new Response('', { headers: { 'Content-Length': '6000000' } }) })).r.status, 413);
});

test('lien collé : page de groupe, webcal, services refusés', () => {
  assert.deepEqual(lireLienCalendrier(' https://edt.univ-nantes.fr/sciences/g123.html?x=1#a '), { lien: NANTES });
  assert.deepEqual(lireLienCalendrier('webcal://edt.univ-nantes.fr/sciences/g123.ics'), { lien: NANTES });
  assert.deepEqual(lireLienCalendrier(GOOGLE), { lien: GOOGLE });
  for (const x of ['', 'bonjour', 'https://edt.univ-nantes.fr/sciences/', 'https://calendar.google.com/calendar/u/0/r', 'https://exemple.fr/a.ics']) assert.ok(lireLienCalendrier(x).erreur, x);
  assert.equal(nomDepuisLien(NANTES), 'g123.ics');
  assert.equal(nomDepuisLien(GOOGLE), 'Google Agenda');
});

test('rafraîchissement : seulement les liens de plus de 6 h', () => {
  const t = Date.parse('2026-12-21T12:00:00Z');
  const c = [{ id: 1, lien: NANTES, importe_le: '2026-12-21T05:00:00Z' }, { id: 2, lien: NANTES, importe_le: '2026-12-21T08:00:00Z' }, { id: 3, importe_le: '2026-01-01T00:00:00Z' }];
  assert.deepEqual(aRafraichir(c, t).map((x) => x.id), [1]);
});

test('CSP : le relais est autorisé seulement s\'il est installé, à son adresse exacte', () => {
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const connexions = page.match(/connect-src ([^;"]+)/)[1].trim().split(/\s+/);
  assert.deepEqual(connexions, ["'self'", 'https://intervals.icu', ...(ADRESSE_RELAIS ? [new URL(ADRESSE_RELAIS).origin] : [])]);
});
