// Import d'une séance depuis un fichier (F-132, ENF-24) : fichiers inventés.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { preparerImport, base64DepuisOctets } from '../js/logique/import-seance.js';

const octets = (texte) => new TextEncoder().encode(texte);

test('fichier texte (.zwo) envoyé tel quel, nom nettoyé', () => {
  const zwo = '<workout_file><name>Seuil test</name><workout><SteadyState Duration="600" Power="0.9"/></workout></workout_file>';
  const r = preparerImport('Seuil <test>.ZWO', octets(zwo));
  assert.equal(r.filename, 'Seuil _test_.ZWO');
  assert.equal(r.file_contents, zwo);
  assert.equal(r.file_contents_base64, undefined);
});

test('fichier binaire (.fit) envoyé en base64', () => {
  const r = preparerImport('seance.fit', new Uint8Array([0, 1, 2, 250, 255]));
  assert.equal(r.file_contents_base64, 'AAEC+v8=');
  assert.equal(base64DepuisOctets(new Uint8Array([104, 105])), 'aGk=');
});

test('formats inconnus, fichiers vides ou trop lourds refusés', () => {
  assert.ok(preparerImport('seance.pdf', octets('x')).erreur);
  assert.ok(preparerImport('seance', octets('x')).erreur);
  assert.ok(preparerImport('seance.erg', new Uint8Array(0)).erreur);
  assert.ok(preparerImport('seance.mrc', new Uint8Array(1000001)).erreur);
});

// --- Import groupé : archive .zip (D-55) ---
import { deflateRawSync } from 'node:zlib';
import { extraireZip, entreesZip, estZip, bilanImport } from '../js/logique/import-seance.js';

// Petite archive .zip construite à la main : [{ nom, contenu: Uint8Array, stocke: bool }].
function zip(fichiers) {
  const locaux = [];
  const centraux = [];
  let decalage = 0;
  for (const f of fichiers) {
    const nom = new TextEncoder().encode(f.nom);
    const donnees = f.stocke ? f.contenu : deflateRawSync(f.contenu);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(f.stocke ? 0 : 8, 8);
    l.writeUInt32LE(donnees.length, 18); l.writeUInt32LE(f.contenu.length, 22); l.writeUInt16LE(nom.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(f.stocke ? 0 : 8, 10);
    c.writeUInt32LE(donnees.length, 20); c.writeUInt32LE(f.contenu.length, 24); c.writeUInt16LE(nom.length, 28); c.writeUInt32LE(decalage, 42);
    locaux.push(l, nom, donnees); centraux.push(c, nom);
    decalage += 30 + nom.length + donnees.length;
  }
  const central = Buffer.concat(centraux);
  const fin = Buffer.alloc(22); fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(fichiers.length, 8); fin.writeUInt16LE(fichiers.length, 10);
  fin.writeUInt32LE(central.length, 12); fin.writeUInt32LE(decalage, 16);
  return new Uint8Array(Buffer.concat([...locaux, central, fin]));
}

test('zip : fichiers de séance extraits (compressés ou stockés), dossiers et autres fichiers ignorés', async () => {
  const fit = new Uint8Array([14, 32, 1, 2, 3, 4, 5, 6, 7, 8]);
  const zwo = octets('<workout_file><name>Seuil inventé</name></workout_file>'.repeat(20));
  const archive = zip([
    { nom: 'seances/Course_Seuil.fit', contenu: fit, stocke: true },
    { nom: 'seances/Velo.zwo', contenu: zwo },
    { nom: '__MACOSX/seances/._Velo.zwo', contenu: octets('x') },
    { nom: 'LISEZMOI.txt', contenu: octets('bonjour') },
  ]);
  const r = await extraireZip(archive);
  assert.equal(r.ignores, 1);
  assert.deepEqual(r.fichiers.map((f) => f.nom), ['Course_Seuil.fit', 'Velo.zwo']);
  assert.deepEqual([...r.fichiers[0].octets], [...fit]);
  assert.equal(new TextDecoder().decode(r.fichiers[1].octets), new TextDecoder().decode(zwo));
  assert.ok(estZip('Seances.ZIP') && !estZip('seance.fit'));
});

test('zip : archive illisible, vide ou trop lourde refusée ; fichier annoncé trop lourd non décompressé', async () => {
  assert.ok(entreesZip(new Uint8Array(0)).erreur);
  assert.ok(entreesZip(octets('pas une archive du tout, juste du texte')).erreur);
  assert.ok(entreesZip(new Uint8Array(5000001)).erreur);
  const archive = zip([{ nom: 'gros.fit', contenu: new Uint8Array(1000001) }]);
  const r = await extraireZip(archive);
  assert.equal(r.fichiers[0].erreur, 'fichier trop lourd');
  assert.equal(r.fichiers[0].octets, undefined);
});

test('bilan : séances importées par sport, échecs à part', () => {
  const b = bilanImport([{ sport: 'CAP' }, { sport: 'NATATION' }, { sport: 'CAP' }, { nom: 'x.fit', erreur: 'refusé' }]);
  assert.equal(b.total, 3);
  assert.deepEqual(b.parSport, [{ sport: 'CAP', nombre: 2 }, { sport: 'NATATION', nombre: 1 }]);
  assert.equal(b.echecs.length, 1);
});

// D-55 : type de séance envoyé avec le fichier (Intervals.icu répond "Missing type" sinon).
import { typeImport, sportFit } from '../js/logique/import-seance.js';

// Petit .fit inventé : en-tête + définition et données d'un message workout (26) dont le champ 4 (sport) vaut "sport".
function fitAvecSport(sport) {
  const def = [0x40, 0, 0, 26, 0, 1, 4, 1, 0];
  const donnees = [0x00, sport];
  const corps = [...def, ...donnees];
  return new Uint8Array([14, 0x20, 0x54, 0x08, corps.length, 0, 0, 0, 0x2e, 0x46, 0x49, 0x54, 0, 0, ...corps, 0, 0]);
}

test('type : lu dans le .fit (course, natation, vélo), sinon deviné par le nom, sinon vélo', () => {
  assert.equal(sportFit(fitAvecSport(5)), 5);
  assert.equal(typeImport('a.fit', fitAvecSport(1)), 'Run');
  assert.equal(typeImport('a.fit', fitAvecSport(5)), 'Swim');
  assert.equal(typeImport('a.fit', fitAvecSport(2)), 'Ride');
  assert.equal(typeImport('Natation_test.fit', new Uint8Array([1, 2, 3])), 'Swim');
  assert.equal(typeImport('Course_seuil.fit', new Uint8Array(0)), 'Run');
  assert.equal(typeImport('seance.erg', octets('x')), 'Ride');
  assert.equal(typeImport('x.zwo', octets('<workout_file><sportType>run</sportType></workout_file>')), 'Run');
  assert.equal(typeImport('x.zwo', octets('<workout_file><sportType>bike</sportType></workout_file>')), 'Ride');
});

test('le corps envoyé contient le type', () => {
  assert.equal(preparerImport('Course.fit', fitAvecSport(1)).type, 'Run');
  assert.equal(preparerImport('x.zwo', octets('<workout_file></workout_file>')).type, 'Ride');
});
