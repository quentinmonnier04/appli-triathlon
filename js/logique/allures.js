// Allures de course à pied en min/km dans les séances structurées (F-169, D-80). Fonctions pures.
// Une étape de course peut porter une allure précise, "allure_s" (secondes au km), à la place de sa zone.
// Texte envoyé, syntaxe du guide officiel (forum d'Intervals.icu, sujet 123701) : "- 1km 4:05/km Pace".

export const ALLURE_MIN_S = 120; // 2:00 /km
export const ALLURE_MAX_S = 900; // 15:00 /km
// Bornes hautes des zones 1 à 4 en % de la vitesse seuil, si le profil n'a pas de zones d'allure.
const BORNES = [78, 88, 94, 100];

// 245 -> "4:05".
export const allureTexte = (s) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;

// "4:05", "4'05", "4:05 /km" -> 245 ; null si vide, NaN si illisible ou hors bornes.
export function lireAllure(texte) {
  const t = String(texte ?? '').replace(/\s+/g, '').toLowerCase();
  if (!t) return null;
  const m = t.match(/^(\d{1,2})(?:[:'\u2019]|min)([0-5]\d)(?:"|s)?(?:(?:min)?\/km)?$/);
  const s = m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
  return s >= ALLURE_MIN_S && s <= ALLURE_MAX_S ? s : NaN;
}

export const allureValide = (s) => s === null || s === undefined || (Number.isInteger(s) && s >= ALLURE_MIN_S && s <= ALLURE_MAX_S);

// Zone (1 à 5) d'une étape : calculée depuis son allure précise et l'allure seuil (m/s), sinon celle choisie. Sert au graphique
// et à reconnaître l'endurance dans un plan, car le texte envoyé garde l'allure et non la zone. null sans allure seuil ni zone.
export function zoneEtape(e, seuil_ms) {
  if (!e?.allure_s || !(seuil_ms > 0)) return e?.zone ?? null;
  const pct = (100000 / e.allure_s) / seuil_ms;
  const i = BORNES.findIndex((b) => pct <= b);
  return i === -1 ? 5 : i + 1;
}

// Allures d'une zone (1 à 5) selon le profil (r : réglages du sport), telles que la montre les reçoit :
// "4:10 à 4:25 /km", "plus lent que 5:23 /km" ; '' sans allure seuil ou sans zones d'allure.
export function plageAllure(zone, r) {
  const bornes = r?.zones_allure;
  if (!zone || !(r?.allure_seuil_ms > 0) || !(bornes?.length >= zone)) return '';
  const allure = (pct) => allureTexte(100000 / (r.allure_seuil_ms * pct));
  const haut = bornes[zone - 1];
  if (zone === 1) return `plus lent que ${allure(haut)} /km`;
  if (haut >= 999) return `plus rapide que ${allure(bornes[zone - 2])} /km`; // 999 = sans limite
  return `${allure(haut)} à ${allure(bornes[zone - 2])} /km`;
}
