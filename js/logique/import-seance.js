// Import d'une séance depuis un fichier (F-132, D-51). Fonctions pures.
// Intervals.icu convertit lui-même les fichiers de séance (POST /athlete/{id}/workouts, champs file_contents pour un
// fichier texte, file_contents_base64 pour un fichier binaire, et filename) : .zwo (Zwift), .mrc, .erg (texte), .fit.

export const FORMATS_IMPORT = ['zwo', 'mrc', 'erg', 'fit'];
export const TAILLE_MAX_IMPORT = 1000000; // 1 Mo : une séance pèse quelques Ko

// Octets -> base64 (par morceaux, pour les fichiers .fit).
export function base64DepuisOctets(octets) {
  let binaire = '';
  for (let i = 0; i < octets.length; i += 0x8000) binaire += String.fromCharCode(...octets.subarray(i, i + 0x8000));
  return btoa(binaire);
}

// D-55 : Intervals.icu exige le type de la séance (Run, Ride, Swim...) avec le fichier ("Missing type" sinon) ;
// il est lu dans le fichier (.fit : champ sport du message workout ou sport ; .zwo : balise sportType), sinon deviné
// d'après le nom, sinon vélo (.erg et .mrc sont des formats de home trainer).
const TYPES_SPORT_FIT = { 1: 'Run', 2: 'Ride', 5: 'Swim', 11: 'Walk', 15: 'Rowing', 4: 'WeightTraining', 10: 'WeightTraining' };

// Sport (numéro FIT) d'un fichier .fit, ou null : messages workout (26, champ 4) ou sport (12, champ 0).
export function sportFit(octets) {
  if (!octets || octets.length < 14) return null;
  const taille = octets[0];
  const fin = Math.min(octets.length, taille + ((octets[4] | (octets[5] << 8) | (octets[6] << 16) | (octets[7] << 24)) >>> 0));
  const definitions = {};
  let p = taille;
  while (p < fin) {
    const h = octets[p++];
    if (h & 0x80) { // en-tête compressé (horodatage) : message de données du type local (h >> 5) & 3
      const d = definitions[(h >> 5) & 3];
      if (!d) return null;
      const r = lireChamps(octets, p, d); if (r.sport !== null) return r.sport; p = r.suite; continue;
    }
    const local = h & 0x0f;
    if (h & 0x40) {
      const bigEndian = octets[p + 1] === 1;
      const num = bigEndian ? (octets[p + 2] << 8) | octets[p + 3] : octets[p + 2] | (octets[p + 3] << 8);
      const n = octets[p + 4];
      p += 5;
      const champs = [];
      for (let i = 0; i < n; i++, p += 3) champs.push({ num: octets[p], taille: octets[p + 1] });
      let dev = 0;
      if (h & 0x20) { const nd = octets[p++]; for (let i = 0; i < nd; i++, p += 3) dev += octets[p + 1]; }
      definitions[local] = { num, champs, dev };
    } else {
      const d = definitions[local];
      if (!d) return null;
      const r = lireChamps(octets, p, d); if (r.sport !== null) return r.sport; p = r.suite;
    }
  }
  return null;
}

function lireChamps(octets, p, d) {
  let sport = null;
  for (const c of d.champs) {
    if (c.taille === 1 && ((d.num === 26 && c.num === 4) || (d.num === 12 && c.num === 0)) && octets[p] !== 0xff) sport = octets[p];
    p += c.taille;
  }
  return { sport, suite: p + d.dev };
}

export function typeImport(nom, octets) {
  const extension = String(nom ?? '').toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';
  if (extension === 'fit') {
    const type = TYPES_SPORT_FIT[sportFit(octets)];
    if (type) return type;
  }
  if (extension === 'zwo') {
    const m = new TextDecoder('utf-8').decode(octets).match(/<sportType>\s*([a-z]+)\s*<\/sportType>/i);
    if (m) return m[1].toLowerCase() === 'run' ? 'Run' : 'Ride';
  }
  const n = String(nom ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/natation|swim|nage|piscine|css/.test(n)) return 'Swim';
  if (/course|run|footing|cap\b|trail/.test(n)) return 'Run';
  return 'Ride';
}

// Nom et contenu d'un fichier choisi -> corps à envoyer, ou { erreur } (format inconnu, fichier vide ou trop lourd).
export function preparerImport(nom, octets) {
  const extension = String(nom ?? '').toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';
  if (!FORMATS_IMPORT.includes(extension)) return { erreur: 'Format non pris en charge : choisis un fichier .zwo, .mrc, .erg ou .fit.' };
  if (!octets?.length) return { erreur: 'Le fichier est vide.' };
  if (octets.length > TAILLE_MAX_IMPORT) return { erreur: 'Fichier trop lourd pour une séance (1 Mo au plus).' };
  const filename = String(nom).replace(/[^\w.\- ]/g, '_').slice(0, 100);
  const type = typeImport(nom, octets); // D-55
  if (extension === 'fit') return { filename, type, file_contents_base64: base64DepuisOctets(octets) };
  return { filename, type, file_contents: new TextDecoder('utf-8').decode(octets) };
}

// --- Import groupé (D-55) : plusieurs fichiers ou une archive .zip ---

export const ZIP_TAILLE_MAX = 5000000; // archive de 5 Mo au plus
export const ZIP_FICHIERS_MAX = 100; // séances par archive

const u16 = (o, i) => o[i] | (o[i + 1] << 8);
const u32 = (o, i) => (o[i] | (o[i + 1] << 8) | (o[i + 2] << 16) | (o[i + 3] << 24)) >>> 0;

export function estZip(nom) {
  return /\.zip$/i.test(String(nom ?? ''));
}

// Entrées d'une archive .zip lues dans le répertoire central : [{ nom, methode, debut, taille, tailleFinale }],
// ou { erreur }. Dossiers, fichiers cachés et métadonnées macOS ignorés ; chiffrement et méthodes autres que
// "stocké" (0) et "deflate" (8) refusés à l'extraction. Le nom gardé est le nom du fichier sans son dossier.
export function entreesZip(octets) {
  if (!octets?.length) return { erreur: "L'archive est vide." };
  if (octets.length > ZIP_TAILLE_MAX) return { erreur: 'Archive trop lourde (5 Mo au plus).' };
  let fin = -1;
  for (let i = octets.length - 22; i >= Math.max(0, octets.length - 65557); i--) {
    if (u32(octets, i) === 0x06054b50) { fin = i; break; }
  }
  if (fin < 0) return { erreur: "Ce fichier .zip est illisible." };
  const nombre = u16(octets, fin + 10);
  let p = u32(octets, fin + 16);
  const entrees = [];
  for (let k = 0; k < nombre; k++) {
    if (p + 46 > octets.length || u32(octets, p) !== 0x02014b50) return { erreur: "Ce fichier .zip est illisible." };
    const drapeaux = u16(octets, p + 8);
    const methode = u16(octets, p + 10);
    const taille = u32(octets, p + 20);
    const tailleFinale = u32(octets, p + 24);
    const lnom = u16(octets, p + 28);
    const local = u32(octets, p + 42);
    const chemin = new TextDecoder('utf-8').decode(octets.subarray(p + 46, p + 46 + lnom));
    p += 46 + lnom + u16(octets, p + 30) + u16(octets, p + 32);
    const nom = chemin.split('/').pop();
    if (!nom || chemin.endsWith('/') || nom.startsWith('.') || chemin.startsWith('__MACOSX/')) continue;
    if (local + 30 > octets.length || u32(octets, local) !== 0x04034b50) return { erreur: "Ce fichier .zip est illisible." };
    const debut = local + 30 + u16(octets, local + 26) + u16(octets, local + 28);
    entrees.push({ nom, methode, chiffre: Boolean(drapeaux & 1), debut, taille, tailleFinale });
  }
  if (entrees.length > ZIP_FICHIERS_MAX) return { erreur: `Trop de fichiers dans l'archive (${ZIP_FICHIERS_MAX} au plus).` };
  return entrees;
}

// Décompression "deflate" brute avec l'API standard du navigateur (DecompressionStream, aussi présente dans Node).
async function inflerBrut(octets) {
  const flux = new Blob([octets]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(flux).arrayBuffer());
}

// Archive .zip -> [{ nom, octets } | { nom, erreur }] pour les fichiers de séance (.zwo, .mrc, .erg, .fit) ; les autres
// fichiers sont ignorés (ignores : nombre). Une entrée annoncée à plus de 1 Mo n'est pas décompressée.
// formats et tailleMax : autres fichiers acceptés (calendriers .ics, F-151).
export async function extraireZip(octets, { formats = FORMATS_IMPORT, tailleMax = TAILLE_MAX_IMPORT } = {}) {
  const entrees = entreesZip(octets);
  if (entrees.erreur) return entrees;
  const fichiers = [];
  let ignores = 0;
  for (const e of entrees) {
    const extension = e.nom.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';
    if (!formats.includes(extension)) { ignores += 1; continue; }
    if (e.chiffre || (e.methode !== 0 && e.methode !== 8)) { fichiers.push({ nom: e.nom, erreur: 'format de compression non pris en charge' }); continue; }
    if (e.tailleFinale > tailleMax) { fichiers.push({ nom: e.nom, erreur: 'fichier trop lourd' }); continue; }
    const brut = octets.subarray(e.debut, e.debut + e.taille);
    try {
      const contenu = e.methode === 0 ? brut.slice() : await inflerBrut(brut);
      fichiers.push({ nom: e.nom, octets: contenu });
    } catch {
      fichiers.push({ nom: e.nom, erreur: 'fichier abîmé' });
    }
  }
  return { fichiers, ignores };
}

// Bilan d'un import groupé : séances importées comptées par sport (codes de logique/sports.js), dans l'ordre
// d'apparition, et échecs. resultats : [{ sport } | { nom, erreur }].
export function bilanImport(resultats) {
  const parSport = new Map();
  const echecs = [];
  for (const r of resultats) {
    if (r.erreur) echecs.push(r);
    else parSport.set(r.sport, (parSport.get(r.sport) ?? 0) + 1);
  }
  return { total: resultats.length - echecs.length, parSport: [...parSport].map(([sport, nombre]) => ({ sport, nombre })), echecs };
}
