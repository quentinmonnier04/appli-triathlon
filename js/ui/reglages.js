// Écran E-07 "Réglages" : identifiants Intervals.icu, test de connexion, déconnexion (F-01, F-02, F-03), thème (ENF-16).
// La clé est saisie masquée et n'est jamais réaffichée (ENF-13).

import {
  lireIdentifiantsAffichables, connecter, seDeconnecter, estConnecte, lireMontre, enregistrerMontre,
  lireTheme, enregistrerTheme, lireMesSports, enregistrerMesSports,
} from '../api/session.js';
import { sport, SPORTS_CHOIX } from '../logique/sports.js';
import { iconeSport } from './icones.js';
import { THEMES } from '../logique/theme.js';
import { appliquerTheme } from './theme.js';
import { validerIdentifiants } from '../logique/connexion.js';
import { MESSAGES, formaterMessage } from '../logique/messages.js';
import { echapperHtml } from '../logique/format.js';
import { VERSION_APP } from '../version.js';
import { message, messageErreurApi, boutonIcone, boutonCrayon, boutonAnnuler, brancherEdition, flecheLien } from './composants.js';
import { terminerVers } from './navigation.js';

export async function afficherReglages(conteneur) {
  const { athleteId, cleEnregistree } = await lireIdentifiantsAffichables();
  const connecte = await estConnecte();
  const montre = await lireMontre();
  const theme = await lireTheme();
  let mesSports = await lireMesSports();

  conteneur.innerHTML = `
    <div class="entete"><h1 class="titre-ecran">Réglages</h1>
      ${connecte ? boutonIcone('fermer', 'Retour au profil', { href: '#/profil' }) : boutonIcone('retour', 'Retour', { href: '#/bienvenue' })}</div>
    <h2 class="titre-section">Intervals.icu</h2>
    <p class="doux">Identifiant et clé se trouvent dans les réglages d'Intervals.icu, section Developer Settings.</p>
    <form class="carte" novalidate>
      <div class="champ">
        <label for="athlete">Identifiant athlète</label>
        <input id="athlete" name="athlete" autocomplete="off" autocapitalize="off" spellcheck="false"
          placeholder="i12345" value="${echapperHtml(athleteId)}">
      </div>
      <div class="champ">
        <label for="cle">Clé API</label>
        <input id="cle" name="cle" type="password" autocomplete="off" autocapitalize="off" spellcheck="false"
          placeholder="${cleEnregistree ? 'Clé enregistrée' : 'Colle ta clé API'}">
        <div class="aide">${cleEnregistree ? 'Laisse vide pour garder la clé enregistrée. ' : ''}La clé reste sur cet appareil et n'est jamais affichée.</div>
      </div>
      <button type="submit" class="bouton principal" id="tester">Tester la connexion</button>
      <div id="resultat" aria-live="polite"></div>
    </form>
    ${connecte ? `<div class="carte"><h2 id="titre-sports">Mes sports</h2>
      <p class="doux">Choisis ce que tu pratiques : l'appli met ces sports en avant dans les séances, le plan et les performances.</p>
      <div class="choix-sport" role="group" aria-labelledby="titre-sports">
        ${SPORTS_CHOIX.map((c) => `<button type="button" class="filtre filtre-sport sport-${c}${mesSports.includes(c) ? ' actif' : ''}" data-mon-sport="${c}" aria-pressed="${mesSports.includes(c)}">${iconeSport(c, 18)} ${echapperHtml(sport(c).libelle)}</button>`).join('')}
      </div><div id="resultat-sports" aria-live="polite"></div></div>` : ''}
    ${connecte ? `<form class="carte" id="form-montre" novalidate><h2>Montre</h2>${boutonCrayon('Modifier la montre')}
      <fieldset class="champs-formulaire"><div class="champ"><label for="montre">Nom affiché sur le profil</label>
        <input id="montre" maxlength="40" value="${echapperHtml(montre)}" placeholder="Ex. Garmin Forerunner 265"></div></fieldset>
      <div class="pile"><button type="submit" class="bouton principal" data-enregistrer>Enregistrer les modifications</button>${boutonAnnuler()}</div>
      <div id="resultat-montre" aria-live="polite"></div></form>` : ''}
    ${connecte ? `<a class="carte carte-lien" href="#/controle"><div class="etiquette-carte">Calculs de l'appli</div>${flecheLien()}
      <p class="doux">Charge et forme calculées par l'appli, comparées à Intervals.icu.</p></a>` : ''}
    <div class="carte"><h2 id="titre-theme">Thème</h2>
      <div class="bascule large" role="group" aria-labelledby="titre-theme">
        ${THEMES.map((t) => `<button type="button" data-theme-choix="${echapperHtml(t.valeur)}"${t.valeur === theme ? ' class="actif" aria-pressed="true"' : ' aria-pressed="false"'}>${echapperHtml(t.libelle)}</button>`).join('')}
      </div>
      <p class="doux">Automatique suit le réglage du téléphone.</p></div>
    ${connecte ? `<div class="carte"><h2>Compte</h2>
      <p class="doux">Efface la clé et les données en cache de cet appareil.</p>
      <button type="button" class="bouton danger" id="deconnecter">Se déconnecter</button></div>` : ''}
    <p class="version">Version ${VERSION_APP}</p>`;

  const form = conteneur.querySelector('form');
  const resultat = conteneur.querySelector('#resultat');
  const bouton = conteneur.querySelector('#tester');

  // Affiche les erreurs de saisie sous les champs.
  function afficherErreursChamps(erreurs) {
    form.querySelectorAll('.erreur-champ').forEach((e) => e.remove());
    form.querySelectorAll('.invalide').forEach((e) => e.classList.remove('invalide'));
    for (const [champ, texte] of Object.entries(erreurs)) {
      const input = form.querySelector(champ === 'athleteId' ? '#athlete' : '#cle');
      input.classList.add('invalide');
      input.insertAdjacentHTML('afterend', `<div class="erreur-champ" role="alert">${echapperHtml(texte)}</div>`);
    }
  }

  // F-01 : "Tester la connexion" ; les identifiants ne sont enregistrés que s'ils sont acceptés.
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const id = form.athlete.value.trim();
    const cle = form.cle.value.trim();
    const erreurs = validerIdentifiants({ athleteId: id, cle: cle || (cleEnregistree ? 'enregistree' : '') });
    afficherErreursChamps(erreurs);
    resultat.innerHTML = '';
    if (Object.keys(erreurs).length) return;

    bouton.disabled = true;
    bouton.textContent = 'Test en cours...'; // ENF-10 : retour visuel immédiat
    try {
      const athlete = await connecter(id, cle);
      form.cle.value = '';
      // F-02 : nom renvoyé par Intervals.icu (M-01)
      resultat.innerHTML = message('succes', formaterMessage('M-01', { nom: athlete.nom }))
        + '<div class="pile"><a class="bouton" href="#/accueil">Aller à l\'accueil</a></div>';
      if (!connecte) await afficherApresConnexion();
    } catch (e) {
      resultat.innerHTML = messageErreurApi(e, { lienReglages: false }); // M-02 ou M-07
    } finally {
      bouton.disabled = false;
      bouton.textContent = 'Tester la connexion';
    }
  });

  // Après une première connexion : la navigation et le bouton de déconnexion apparaissent.
  async function afficherApresConnexion() {
    document.dispatchEvent(new CustomEvent('connexion-changee'));
    const resultatHtml = resultat.innerHTML;
    await afficherReglages(conteneur);
    conteneur.querySelector('#resultat').innerHTML = resultatHtml;
  }

  // F-50 : nom de la montre, enregistré sur l'appareil ; en lecture avec le crayon (D-27).
  const formMontre = conteneur.querySelector('#form-montre');
  if (formMontre) {
    const edition = brancherEdition(formMontre, {
      reseau: false, // réglage de l'appareil : pas besoin de réseau
      surAnnuler: async () => { formMontre.montre.value = await lireMontre(); edition.passer(true); },
    });
    formMontre.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      await enregistrerMontre(formMontre.montre.value);
      formMontre.montre.value = await lireMontre();
      edition.passer(true);
      conteneur.querySelector('#resultat-montre').innerHTML = message('succes', 'Montre enregistrée.');
    });
  }

  // F-163 : un appui ajoute ou retire un sport ; il en reste toujours au moins un. Enregistré tout de suite.
  conteneur.querySelectorAll('[data-mon-sport]').forEach((b) => b.addEventListener('click', async () => {
    const code = b.dataset.monSport;
    const suite = mesSports.includes(code) ? mesSports.filter((c) => c !== code) : [...mesSports, code];
    const zoneSports = conteneur.querySelector('#resultat-sports');
    if (!suite.length) { zoneSports.innerHTML = message('info', 'Garde au moins un sport.'); return; }
    mesSports = suite;
    zoneSports.innerHTML = '';
    b.classList.toggle('actif', suite.includes(code));
    b.setAttribute('aria-pressed', String(suite.includes(code)));
    await enregistrerMesSports(suite);
  }));

  // ENF-16 : thème appliqué tout de suite et enregistré sur l'appareil.
  conteneur.querySelectorAll('[data-theme-choix]').forEach((b) => b.addEventListener('click', async () => {
    const choix = b.dataset.themeChoix;
    appliquerTheme(choix);
    conteneur.querySelectorAll('[data-theme-choix]').forEach((x) => {
      const actif = x === b;
      x.classList.toggle('actif', actif);
      x.setAttribute('aria-pressed', String(actif));
    });
    await enregistrerTheme(choix);
  }));

  // F-03 : "Se déconnecter" après confirmation M-06, puis retour à l'écran de bienvenue.
  conteneur.querySelector('#deconnecter')?.addEventListener('click', async () => {
    if (!confirm(MESSAGES['M-06'])) return;
    await seDeconnecter();
    appliquerTheme('auto'); // les réglages de l'appareil sont effacés, thème compris
    document.dispatchEvent(new CustomEvent('connexion-changee'));
    terminerVers('#/bienvenue');
  });
}
