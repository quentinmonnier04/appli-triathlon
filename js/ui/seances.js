// Écran E-10 "Mes séances" (F-88, D-24, D-25) : banque de séances de la bibliothèque Intervals.icu, ouverte depuis
// le Profil, rangée par sport puis par type de séance (logique/types-seance.js). Filtre par sport dans l'adresse
// (#/seances?sport=CAP). L'éditeur ouvert d'ici revient ici après une modification.

import { lirePreparation, importerSeance } from '../api/preparation.js';
import { preparerImport, estZip, extraireZip, bilanImport } from '../logique/import-seance.js';
import { pauseEntreRequetes } from '../api/client.js';
import { lireAlluresSeuil, lireReglagesSports } from '../api/profil.js';
import { volumeSeance_s } from '../logique/plan.js';
import { rangerSeances } from '../logique/types-seance.js';
import { sport } from '../logique/sports.js';
import { echapperHtml, formaterDureeLongue } from '../logique/format.js';
import { messageErreurApi, squelette, boutonIcone, message, ligneCible, surveillerReseau } from './composants.js';
import { icone, iconeSport } from './icones.js';

// Une séance : titre et durée estimée.
function ligne(s, allures, reglages) {
  const duree = s.sport === 'REPOS' ? '' : formaterDureeLongue(volumeSeance_s(s, allures));
  return `<li><a class="ligne-seance" href="#/seance-type/${encodeURIComponent(s.id)}?retour=seances">
    <span class="seance-type-titre">${echapperHtml(s.titre)}</span>
    <span class="doux">${echapperHtml(duree)}</span>${ligneCible(s, reglages)}</a></li>`;
}

// Une carte par sport, un groupe par type.
function carteSport(g, allures, reglages) {
  const s = sport(g.sport);
  return `<section class="carte sport-${s.code}">
    <h2 class="sport-titre">${iconeSport(s.code, 18)}<span class="sport-titre-texte">${echapperHtml(s.libelle)}</span><span class="compte-type">${g.nb}</span></h2>
    ${g.groupes.map((t) => `<div class="groupe-type"><div class="etiquette-carte">${echapperHtml(t.type)} <span class="compte-type">${t.seances.length}</span></div>
      <ul class="liste-seances">${t.seances.map((x) => ligne(x, allures, reglages)).join('')}</ul></div>`).join('')}
  </section>`;
}

export async function afficherSeances(conteneur, segments = [], params = {}) {
  conteneur.innerHTML = `<div class="entete entete-retour">${boutonIcone('retour', 'Retour', { href: '#/profil' })}
    <span class="titre-petit">Mes séances</span><span class="espace-bouton"></span></div>
    <div id="ecran-seances">${squelette()}</div>`;
  const zone = conteneur.querySelector('#ecran-seances');

  let preparation;
  let allures;
  let reglages; // F-176
  try {
    [preparation, allures, reglages] = await Promise.all([lirePreparation(), lireAlluresSeuil(), lireReglagesSports()]);
  } catch (e) {
    if (!zone.isConnected) return;
    zone.innerHTML = `${messageErreurApi(e)}<div class="pile"><button type="button" class="bouton" id="reessayer">Réessayer</button></div>`;
    zone.querySelector('#reessayer').addEventListener('click', () => afficherSeances(conteneur, segments, params));
    return;
  }
  if (!zone.isConnected) return;

  const seances = (preparation.seances ?? []).filter((s) => !s.retiree); // D-27 : séances retirées cachées
  const tous = rangerSeances(seances);
  // Filtre contrôlé (D-21) : seulement un sport présent dans la banque.
  const filtre = tous.some((g) => g.sport === params.sport) ? params.sport : null;
  const ranges = filtre ? tous.filter((g) => g.sport === filtre) : tous;
  const filtres = tous.length > 1 ? `<nav class="filtres" aria-label="Filtrer par sport">
      <a class="filtre${filtre ? '' : ' actif'}" href="#/seances"${filtre ? '' : ' aria-current="page"'}>Tous</a>
      ${tous.map((g) => `<a class="filtre filtre-sport sport-${g.sport}${g.sport === filtre ? ' actif' : ''}" href="#/seances?sport=${g.sport}"${g.sport === filtre ? ' aria-current="page"' : ''}>
        ${iconeSport(g.sport, 16)} ${echapperHtml(sport(g.sport).libelle)}</a>`).join('')}</nav>` : '';

  zone.innerHTML = `<p class="doux">Tes séances types, rangées par sport et par type. Crée-les et modifie-les ici, puis place-les dans tes blocs depuis Objectif et plan.</p>
    ${filtres}
    ${ranges.length ? ranges.map((g) => carteSport(g, allures, reglages)).join('') : '<div class="carte"><p class="doux">Aucune séance pour l\'instant.</p></div>'}
    <div class="pile"><a class="bouton principal" href="#/seance-type/nouvelle?retour=seances">${icone('plus', 18)} Nouvelle séance</a>
      <label class="bouton ecriture-label" for="fichier-seance">Importer des fichiers (.fit, .zwo, .erg, .mrc ou .zip)</label>
      <input type="file" id="fichier-seance" class="lecteur" accept=".zwo,.mrc,.erg,.fit,.zip" multiple></div>
    <div id="hors-ligne-import"></div><div id="resultat-import" aria-live="polite"></div>
    <p class="doux petit-texte">Importer : télécharge des séances sur un site (fichiers Zwift .zwo, .fit...) ou une archive .zip qui en contient, puis choisis-les ici, plusieurs à la fois si tu veux. Elles sont converties, ajoutées à Mes séances et rangées par sport ; tu peux ensuite les modifier.</p>`;

  // F-132 : import d'un fichier de séance, lu sur l'appareil puis converti par Intervals.icu. Écriture en ligne seulement.
  const champ = zone.querySelector('#fichier-seance');
  const resultat = zone.querySelector('#resultat-import');
  surveillerReseau(zone, zone.querySelector('#hors-ligne-import'), [champ]); // ENF-07
  // D-55 : plusieurs fichiers à la fois, et archives .zip décompressées sur l'appareil ; une séance à la fois vers
  // Intervals.icu (petite pause entre deux envois, D-49), puis bilan par sport.
  champ.addEventListener('change', () => {
    importerChoisis().catch((e) => { // une erreur imprévue s'affiche au lieu de bloquer l'écran en silence
      resultat.innerHTML = message('erreur', `Import interrompu : ${e?.message ?? e}`);  // texte, pas du HTML (message() échappe)
    }).finally(() => { champ.value = ''; });
  });

  async function importerChoisis() {
    // Fichiers lus avant de vider le champ (iPhone : un fichier choisi dans Fichiers peut ne plus être lisible après).
    const lus = [];
    resultat.innerHTML = message('info', 'Lecture des fichiers...'); // ENF-10
    for (const f of [...(champ.files ?? [])]) lus.push({ nom: f.name, octets: new Uint8Array(await f.arrayBuffer()) });
    if (!lus.length) { resultat.innerHTML = ''; return; }
    const aEnvoyer = [];
    const resultats = [];
    let ignores = 0;
    for (const { nom, octets } of lus) {
      const f = { name: nom };
      if (!estZip(f.name)) { aEnvoyer.push({ nom: f.name, octets }); continue; }
      const extrait = await extraireZip(octets);
      if (extrait.erreur) { resultats.push({ nom: f.name, erreur: extrait.erreur }); continue; }
      ignores += extrait.ignores;
      for (const x of extrait.fichiers) (x.erreur ? resultats : aEnvoyer).push(x);
    }
    if (!aEnvoyer.length && !resultats.length) {
      resultat.innerHTML = message('erreur', 'Aucun fichier de séance (.zwo, .mrc, .erg, .fit) trouvé.');
      return;
    }
    for (const [i, f] of aEnvoyer.entries()) {
      if (!resultat.isConnected) return;
      resultat.innerHTML = message('info', `Import ${i + 1} sur ${aEnvoyer.length}...`);
      const prepare = preparerImport(f.nom, f.octets);
      if (prepare.erreur) { resultats.push({ nom: f.nom, erreur: prepare.erreur }); continue; }
      try {
        const seance = await importerSeance(prepare);
        resultats.push({ sport: seance.sport, titre: seance.titre });
      } catch (e) {
        if (e.type === 'IDENTIFIANTS' || e.type === 'RESEAU') { resultat.innerHTML = messageErreurApi(e); return; }
        // D-55 : raison donnée par Intervals.icu, pour comprendre un refus.
        resultats.push({ nom: f.nom, erreur: `refusé${e.statut ? ` (HTTP ${e.statut})` : ''}${e.detail ? ` : ${e.detail}` : ''}` });
      }
      if (i < aEnvoyer.length - 1) await pauseEntreRequetes();
    }
    const bilan = bilanImport(resultats);
    const parSport = bilan.parSport.map((x) => `${x.nombre} ${sport(x.sport).libelle.toLowerCase()}`).join(', ');
    const textes = [];
    if (bilan.total) textes.push(message('succes', `${bilan.total} séance${bilan.total > 1 ? 's' : ''} importée${bilan.total > 1 ? 's' : ''}${parSport ? ` : ${parSport}` : ''}. Touche une séance pour vérifier son type.`)); // texte, pas du HTML
    if (bilan.echecs.length) textes.push(message('erreur', `Non importé : ${bilan.echecs.map((x) => `${x.nom} (${x.erreur})`).join(', ')}.`)); // texte, pas du HTML
    if (ignores) textes.push(message('info', `${ignores} fichier${ignores > 1 ? 's' : ''} de l'archive ignoré${ignores > 1 ? 's' : ''} (pas une séance).`));
    if (!bilan.total) { resultat.innerHTML = textes.join(''); return; }
    await afficherSeances(conteneur, segments, params);
    conteneur.querySelector('#resultat-import')?.insertAdjacentHTML('beforeend', textes.join(''));
  }
}
