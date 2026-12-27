// Lecture d'un glissement du doigt vers la gauche ou la droite (F-159). Fonctions pures.

const SEUIL_DEPART = 10; // px avant de décider du sens du geste
const SEUIL_VITESSE = 0.4; // px par ms : un geste vif suffit, même court

// null = trop tôt pour savoir ; 'HORIZONTAL' = changer de période ; 'VERTICAL' = laisser défiler la page.
export function intentionGeste(dx, dy) {
  if (Math.hypot(dx, dy) < SEUIL_DEPART) return null;
  return Math.abs(dx) > Math.abs(dy) * 1.2 ? 'HORIZONTAL' : 'VERTICAL';
}

// Au relâchement : 1 = période suivante (doigt vers la gauche), -1 = précédente, 0 = on ne change pas.
// vitesse : celle des derniers instants, en px par ms, avec son signe (un retour en arrière annule le geste).
export function sensBalayage(dx, vitesse, largeur) {
  const sens = dx < 0 ? 1 : -1;
  const vif = Math.abs(vitesse) > SEUIL_VITESSE;
  if (vif && vitesse * dx < 0) return 0;
  if (Math.abs(dx) >= Math.min(110, largeur * 0.25)) return sens;
  return vif && Math.abs(dx) > 30 ? sens : 0;
}
