// Relais de calendriers (F-154), à coller dans un Worker Cloudflare gratuit. Il n'est pas publié avec l'appli.
// Nantes Université et Google Agenda n'autorisent pas la lecture de leurs calendriers depuis un site web (CORS) :
// ce relais va chercher le fichier .ics demandé par l'appli et le lui rend. Il n'enregistre rien et ne contient aucun secret.
// Il refuse tout autre site : seules les adresses de calendrier de ces deux services passent.

// Sites autorisés à utiliser le relais : l'appli en ligne et le serveur local de développement.
const ORIGINES = ['https://quentinmonnier04.github.io', 'http://localhost:8000', 'http://127.0.0.1:8000'];

const CALENDRIERS = {
  'edt.univ-nantes.fr': /^\/[\w-]+\/[gmrs]\d+\.ics$/,
  'calendar.google.com': /^\/calendar\/ical\/[^/]+\/(public|private-[^/]+)\/basic\.ics$/,
};
const TAILLE_MAX = 5000000; // 5 Mo

// Adresse demandée -> { adresse, enTetes }, ou null si elle n'est pas un calendrier autorisé.
// Certaines composantes de Nantes donnent un identifiant et un mot de passe dans l'adresse (https://nom:mot@...).
function verifier(texte) {
  let u;
  try { u = new URL(texte); } catch { return null; }
  if (u.protocol !== 'https:' || u.port || !Object.hasOwn(CALENDRIERS, u.hostname) || !CALENDRIERS[u.hostname].test(u.pathname)) return null;
  const enTetes = { Accept: 'text/calendar' };
  if (u.username) {
    const octets = new TextEncoder().encode(`${decodeURIComponent(u.username)}:${decodeURIComponent(u.password)}`);
    enTetes.Authorization = `Basic ${btoa(String.fromCharCode(...octets))}`;
  }
  return { adresse: `https://${u.hostname}${u.pathname}`, enTetes };
}

export default {
  async fetch(requete) {
    const origine = requete.headers.get('Origin');
    if (!ORIGINES.includes(origine)) return new Response('Accès refusé', { status: 403 });
    const cors = { 'Access-Control-Allow-Origin': origine, Vary: 'Origin', 'Cache-Control': 'no-store' };
    const refus = (statut, texte) => new Response(texte, { status: statut, headers: cors });
    if (requete.method !== 'POST') return refus(405, 'Méthode refusée');

    // L'adresse arrive dans le corps, pas dans l'URL : une adresse secrète de Google ne se retrouve pas dans les journaux.
    const texte = await requete.text();
    let cible = null;
    try { cible = texte.length <= 1000 ? verifier(texte.trim()) : null; } catch { /* identifiants mal encodés */ }
    if (!cible) return refus(400, 'Adresse de calendrier refusée');

    let reponse;
    try {
      reponse = await fetch(cible.adresse, { headers: cible.enTetes, redirect: 'manual' });
    } catch {
      return refus(502, 'Calendrier injoignable');
    }
    if (reponse.status === 401 || reponse.status === 403 || reponse.status === 404) return refus(404, 'Calendrier introuvable ou protégé');
    if (reponse.status !== 200) return refus(502, 'Calendrier injoignable');
    if (Number(reponse.headers.get('Content-Length')) > TAILLE_MAX) return refus(413, 'Calendrier trop lourd');
    return new Response(reponse.body, { headers: { ...cors, 'Content-Type': 'text/calendar; charset=utf-8', 'X-Content-Type-Options': 'nosniff' } });
  },
};
