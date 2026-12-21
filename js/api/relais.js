// Relais de calendriers (F-154, ENF-12) : petit programme Cloudflare de Quentin (relais/worker.js) qui rend les fichiers
// .ics de Nantes Université et de Google Agenda. Adresse vide : l'ajout par lien est masqué.
// La même adresse doit figurer dans connect-src (index.html) ; tests/relais.test.js le vérifie.

export const ADRESSE_RELAIS = 'https://dawn-fire-5a35.quentin-monnier-04.workers.dev/';

const ERREURS = {
  400: 'Ce lien de calendrier est refusé.',
  404: 'Calendrier introuvable ou protégé : vérifie le lien.',
  413: 'Calendrier trop lourd (5 Mo au plus).',
};

// Texte .ics d'un lien déjà contrôlé (logique/lien-calendrier.js) ; lève une Error avec un message lisible.
export async function telechargerCalendrier(lien) {
  let reponse;
  try {
    reponse = await fetch(ADRESSE_RELAIS, { method: 'POST', body: lien, referrerPolicy: 'no-referrer', credentials: 'omit' });
  } catch {
    throw new Error('Calendrier injoignable. Réessaie dans un instant.');
  }
  if (!reponse.ok) throw new Error(ERREURS[reponse.status] ?? 'Calendrier injoignable. Réessaie dans un instant.');
  return reponse.text();
}
