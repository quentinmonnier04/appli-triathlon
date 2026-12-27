// Disponibilités (F-150, F-151, F-154) : horaires de travail et calendriers, gardés sur l'appareil seulement.
// Un calendrier importé d'un fichier ne donne lieu à aucune requête ; un calendrier suivi par un lien passe par le relais. Effacées par "Se déconnecter" (F-03).

import { lireDisponibilites as lire, ecrireDisponibilites as ecrire } from '../cache/stockage.js';
import { normaliserDisponibilites, placerCalendrier, nomCalendrier, periodeImport } from '../logique/disponibilites.js';
import { nomDepuisLien, aRafraichir } from '../logique/lien-calendrier.js';
import { ajouterCaptures } from '../logique/import-captures.js';
import { lireIcs } from '../logique/ics.js';
import { jourISO } from '../logique/dates.js';
import { ADRESSE_RELAIS, telechargerCalendrier } from './relais.js';

// Vrai si le relais est installé : l'ajout par lien est alors proposé (F-154).
export const LIENS_DISPONIBLES = Boolean(ADRESSE_RELAIS);

const nouvelId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export async function lireDisponibilites() {
  return normaliserDisponibilites(await lire());
}

// id null : nouvel horaire ; sinon remplace l'horaire existant.
export async function enregistrerPlage(plage, id = null) {
  const d = await lireDisponibilites();
  const plages = id ? d.plages.map((p) => (p.id === id ? { ...plage, id } : p)) : [...d.plages, { ...plage, id: nouvelId() }];
  await ecrire({ ...d, plages });
}

export async function supprimerPlage(id) {
  const d = await lireDisponibilites();
  await ecrire({ ...d, plages: d.plages.filter((p) => p.id !== id) });
}

// idRemplace : calendrier mis à jour ; sinon un calendrier du même nom est remplacé, ou ajouté.
export async function enregistrerCalendrier({ nom, evenements }, idRemplace = null) {
  const calendrier = { id: nouvelId(), nom, evenements, importe_le: new Date().toISOString() };
  await ecrire(placerCalendrier(await lireDisponibilites(), calendrier, idRemplace));
}

// F-157 : créneaux lus sur des captures d'écran, en une seule écriture.
export async function enregistrerCaptures(lus) {
  await ecrire(ajouterCaptures(await lireDisponibilites(), lus, { nouvelId, maintenant: new Date().toISOString() }));
}

// F-154 : télécharge un calendrier suivi par un lien ; lève une Error lisible si le lien ne donne pas de calendrier.
async function telecharger(lien) {
  const r = lireIcs(await telechargerCalendrier(lien), periodeImport(jourISO()));
  if (r.erreur) throw new Error("Ce lien ne donne pas de calendrier.");
  return { id: nouvelId(), nom: nomCalendrier(nomDepuisLien(lien), r.nom), evenements: r.creneaux, lien, importe_le: new Date().toISOString() };
}

// Ajoute un calendrier par son lien (contrôlé par lireLienCalendrier) ; renvoie son nombre de créneaux.
export async function suivreCalendrier(lien) {
  const calendrier = await telecharger(lien);
  const d = await lireDisponibilites();
  await ecrire(placerCalendrier(d, calendrier, d.calendriers.find((c) => c.lien === lien)?.id ?? null));
  return calendrier.evenements.length;
}

// Recharge un calendrier suivi. L'ancien contenu reste si le chargement échoue ou si le calendrier a été retiré entre-temps.
export async function actualiserCalendrier({ id, lien }) {
  const calendrier = await telecharger(lien);
  const d = await lireDisponibilites();
  if (d.calendriers.some((c) => c.id === id)) await ecrire(placerCalendrier(d, calendrier, id));
}

// Recharge en silence les calendriers suivis de plus de 6 h ; renvoie true si au moins un a été rechargé.
export async function actualiserCalendriers() {
  if (!LIENS_DISPONIBLES || !navigator.onLine) return false;
  let change = false;
  for (const c of aRafraichir((await lireDisponibilites()).calendriers)) {
    try { await actualiserCalendrier(c); change = true; } catch { /* ancien contenu gardé, sa date reste affichée */ }
  }
  return change;
}

export async function supprimerCalendrier(id) {
  const d = await lireDisponibilites();
  await ecrire({ ...d, calendriers: d.calendriers.filter((c) => c.id !== id) });
}
