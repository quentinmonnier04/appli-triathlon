// Lien d'un calendrier à suivre (F-154) : contrôle et mise en forme de l'adresse collée. Fonctions pures.
// Mêmes services que relais/worker.js.

const RAFRAICHIR_APRES_MS = 6 * 3600000; // Nantes met ses calendriers à jour chaque nuit

// Adresse collée -> { lien } ou { erreur }. La page d'un groupe de Nantes (.html) devient son calendrier (.ics).
export function lireLienCalendrier(texte) {
  let u;
  try { u = new URL(String(texte ?? '').trim().replace(/^(webcal|http):\/\//i, 'https://')); } catch { return { erreur: 'Colle une adresse complète, qui commence par https://.' }; }
  if (u.hostname === 'edt.univ-nantes.fr') {
    u.pathname = u.pathname.replace(/\.html$/, '.ics');
    if (!/^\/[\w-]+\/[gmrs]\d+\.ics$/.test(u.pathname)) return { erreur: "Ouvre d'abord l'emploi du temps de ton groupe, puis copie l'adresse de cette page ou du lien ICS." };
  } else if (u.hostname === 'calendar.google.com') {
    if (!/^\/calendar\/ical\/[^/]+\/(public|private-[^/]+)\/basic\.ics$/.test(u.pathname)) return { erreur: "Copie l'adresse secrète au format iCal, qui finit par basic.ics." };
  } else return { erreur: 'Seuls les liens de Nantes Université (version 1) et de Google Agenda sont acceptés.' };
  u.search = '';
  u.hash = '';
  return { lien: u.href };
}

// Nom proposé d'après le lien : "g123.ics" pour Nantes, "Google Agenda" sinon (le nom interne du calendrier prime).
export function nomDepuisLien(lien) {
  const u = new URL(lien);
  return u.hostname === 'calendar.google.com' ? 'Google Agenda' : u.pathname.split('/').pop();
}

// Calendriers suivis par un lien et chargés il y a plus de 6 h.
export function aRafraichir(calendriers, maintenant = Date.now()) {
  return calendriers.filter((c) => c.lien && maintenant - Date.parse(c.importe_le) > RAFRAICHIR_APRES_MS);
}
