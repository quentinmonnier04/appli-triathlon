// Lien d'un calendrier à suivre (F-154) : contrôle et mise en forme de l'adresse collée. Fonctions pures.
// Mêmes services que relais/worker.js.

const RAFRAICHIR_APRES_MS = 6 * 3600000; // Nantes met ses calendriers à jour chaque nuit

// Adresse collée -> { lien } ou { erreur }. La page d'un groupe de Nantes (.html) devient son calendrier (.ics).
export function lireLienCalendrier(texte) {
  let u;
  try { u = new URL(String(texte ?? '').trim().replace(/^(webcal|http):\/\//i, 'https://')); } catch { return { erreur: 'Colle une adresse complète, qui commence par https://.' }; }
  if (u.hostname === 'edt.univ-nantes.fr') {
    u.pathname = u.pathname.replace(/\.(html|xml)$/, '.ics');
    if (!/^\/[\w-]+\/[gmrs]\d+\.ics$/.test(u.pathname)) return { erreur: "Cette adresse est celle de la liste, pas d'un groupe. Touche ton groupe dans la liste, puis copie l'adresse de la page qui s'ouvre (elle finit par g et des chiffres, comme g123.html)." };
  } else if (u.hostname === 'calendar.google.com') {
    if (!/^\/calendar\/ical\/[^/]+\/(public|private-[^/]+)\/basic\.ics$/.test(u.pathname)) return { erreur: "Copie l'adresse secrète au format iCal, qui finit par basic.ics." };
  } else if (u.hostname.endsWith('univ-nantes.fr')) {
    return { erreur: "Cette page de l'université ne donne pas de calendrier à l'appli. Il faut la version 1 de l'emploi du temps, dont l'adresse commence par https://edt.univ-nantes.fr/." };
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
