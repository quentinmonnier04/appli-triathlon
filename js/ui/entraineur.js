// Écran E-16 "Entraîneur" (côté athlète, lot LCO : F-145, F-146, D-52) : les séances que mon coach a mises dans mon
// calendrier, 14 jours passés (faite ou non) et 14 jours à venir. Route : #/entraineur.
// Affiché depuis le cache, puis mis à jour depuis Intervals.icu si besoin (5.5, ENF-11).

import { lireEntraineurEnCache, rafraichirEntraineur } from '../api/coach.js';
import { seancesEntraineur, prochaineSeanceCoach } from '../logique/coach.js';
import { lireReglagesSports } from '../api/profil.js';
import { estPerime } from '../logique/activites.js';
import { jourISO } from '../logique/dates.js';
import { echapperHtml, formaterDate } from '../logique/format.js';
import { bandeauHorsLigne, messageErreurApi, squelette, boutonIcone, carteSeancePrevue, flecheLien } from './composants.js';

function rendre(donnees, jour, reglages) {
  const { a_venir: aVenir, passees } = seancesEntraineur(donnees.seances, donnees.faites, jour);
  if (!aVenir.length && !passees.length) {
    return '<div class="carte"><p class="doux">Aucune séance de ton coach sur les 14 derniers et les 14 prochains jours.</p></div>';
  }
  const venir = aVenir.length
    ? aVenir.map((s) => carteSeancePrevue(s, { mention: formaterDate(s.date), reglages })).join('')
    : '<div class="carte"><p class="doux">Rien de prévu pour l\'instant.</p></div>';
  const passe = passees.map((s) => carteSeancePrevue(s, { mention: `${formaterDate(s.date)} · ${s.faite ? 'faite' : 'non faite'}`, reglages })).join('');
  return `<h2 class="titre-section">À venir</h2>${venir}${passees.length ? `<h2 class="titre-section">Les 14 derniers jours</h2>${passe}` : ''}`;
}

export async function afficherEntraineur(conteneur) {
  const jour = jourISO();
  conteneur.innerHTML = `
    <div class="entete entete-retour">${boutonIcone('retour', 'Retour', { href: '#/profil' })}
      <span class="titre-petit">Entraîneur</span>${boutonIcone('rafraichir', 'Rafraîchir', { id: 'rafraichir' })}</div>
    <p class="doux">Les séances préparées par ton coach. Elles partent sur ta montre comme les autres.</p>
    <div id="etat"></div>
    <div id="entraineur">${squelette()}</div>`;
  const $ = (sel) => conteneur.querySelector(sel);
  const zone = $('#entraineur');
  let donnees = null;
  const reglages = await lireReglagesSports(); // F-176

  async function rafraichir() {
    const bouton = $('#rafraichir');
    bouton?.classList.add('tourne');
    try {
      const frais = await rafraichirEntraineur(jour);
      if (!conteneur.contains(zone)) return;
      donnees = { ...frais.donnees, charge_le: frais.charge_le };
      $('#etat').innerHTML = '';
      zone.innerHTML = rendre(donnees, jour, reglages);
    } catch (e) {
      if (!conteneur.contains(zone)) return;
      if (donnees && e.type !== 'IDENTIFIANTS') {
        $('#etat').innerHTML = bandeauHorsLigne(donnees.charge_le); // ENF-06
      } else {
        $('#etat').innerHTML = messageErreurApi(e);
        if (!donnees) zone.innerHTML = '<div class="pile"><button type="button" class="bouton" id="reessayer">Réessayer</button></div>';
        $('#reessayer')?.addEventListener('click', () => { zone.innerHTML = squelette(); rafraichir(); });
      }
    } finally {
      bouton?.classList.remove('tourne');
    }
  }

  $('#rafraichir').addEventListener('click', rafraichir);
  const cache = await lireEntraineurEnCache();
  if (cache && cache.donnees.jour === jour) {
    donnees = { ...cache.donnees, charge_le: cache.charge_le };
    zone.innerHTML = rendre(donnees, jour, reglages);
    if (!estPerime(cache.charge_le)) return;
  }
  await rafraichir();
}

// Données de l'écran Entraîneur pour les cartes du Profil et de l'accueil : cache de moins d'une heure, sinon
// rechargées ; null en cas d'erreur (hors ligne...).
async function donneesEntraineur(jour) {
  const cache = await lireEntraineurEnCache();
  if (cache && cache.donnees.jour === jour && !estPerime(cache.charge_le, Date.now() - 55 * 60 * 1000)) return cache.donnees;
  try { return (await rafraichirEntraineur(jour)).donnees; } catch { return cache?.donnees ?? null; }
}

// Carte du Profil (F-145) : seulement si mon coach m'a programmé des séances récemment ou à venir.
export async function carteEntraineurProfil() {
  const d = await donneesEntraineur(jourISO());
  if (!d?.seances.length) return '';
  return `<a class="carte carte-lien" href="#/entraineur"><div class="etiquette-carte">Entraîneur</div>${flecheLien()}
    <p class="doux">Les séances préparées par ton coach.</p></a>`;
}

// F-146 : prochaine séance de mon coach dans les 7 jours, pour l'accueil.
export async function carteProchaineSeanceCoach() {
  const jour = jourISO();
  const d = await donneesEntraineur(jour);
  const s = d ? prochaineSeanceCoach(d.seances, jour, d.faites) : null;
  if (!s) return '';
  return `<div class="etiquette-carte titre-coach">De ton coach · ${echapperHtml(s.date === jour ? "aujourd'hui" : formaterDate(s.date))}
    · <a href="#/entraineur">tout voir</a></div>${carteSeancePrevue(s, { reglages: await lireReglagesSports() })}`;
}
