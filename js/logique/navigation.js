// Chemin des écrans ouverts (ENF-17, D-76), du premier à celui affiché. Un écran n'y est jamais deux fois : le bouton
// retour remonte toujours d'un cran, sans boucle. Fonctions pures.

// "#/agenda?vue=mois" et "#/agenda?vue=semaine" sont le même écran ; "#/activite/1" et "#/activite/2" non.
export function cleEcran(adresse) {
  return String(adresse ?? '').replace(/^#?\/?/, '').split('?')[0].replace(/\/$/, '');
}

// Ce que devient le chemin quand on ouvre une adresse. remplace : l'écran affiché n'a plus lieu d'être (séance créée,
// supprimée...), on n'y reviendra pas. Résultat : { pile, reculer (écrans à remonter), ajouter (vrai : un cran de plus) }.
export function cheminVers(pile, adresse, { remplace = false } = {}) {
  const i = pile.findIndex((a) => cleEcran(a) === cleEcran(adresse));
  if (i !== -1) return { pile: [...pile.slice(0, i), adresse], reculer: pile.length - 1 - i, ajouter: false };
  if (remplace || !pile.length) return { pile: [...pile.slice(0, -1), adresse], reculer: 0, ajouter: false };
  return { pile: [...pile, adresse], reculer: 0, ajouter: true };
}

// Un cran en arrière est-il possible ? L'écran de bienvenue ne compte pas : une fois connecté, il renvoie ailleurs.
export function peutReculer(pile) {
  return pile.length > 1 && cleEcran(pile.at(-2)) !== 'bienvenue';
}
