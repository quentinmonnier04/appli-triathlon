// Écran E-17 "Mes disponibilités" (F-150, F-151, F-154, F-156) : horaires de travail répétés sur une période, calendriers .ics
// importés ou suivis par un lien (Nantes Université, Google Agenda). Tout reste sur l'appareil : utilisable hors ligne.

import {
  lireDisponibilites, enregistrerPlage, supprimerPlage, enregistrerCalendrier, supprimerCalendrier,
  LIENS_DISPONIBLES, suivreCalendrier, actualiserCalendrier,
} from '../api/disponibilites.js';
import { validerPlage, nomCalendrier, periodeImport } from '../logique/disponibilites.js';
import { lireLienCalendrier } from '../logique/lien-calendrier.js';
import { lireIcs, ICS_TAILLE_MAX } from '../logique/ics.js';
import { estZip, extraireZip } from '../logique/import-seance.js';
import { jourISO } from '../logique/dates.js';
import { echapperHtml, formaterDate, formaterHorodatage } from '../logique/format.js';
import { boutonIcone, message } from './composants.js';
import { icone } from './icones.js';
import { periodesDe } from '../logique/periodes.js';
import { brancherPeriodes } from './periodes.js';

const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

function periode(p) {
  if (p.du && p.au) return p.du === p.au ? `le ${formaterDate(p.du)}` : `du ${formaterDate(p.du)} au ${formaterDate(p.au)}`;
  if (p.du) return `à partir du ${formaterDate(p.du)}`;
  return `jusqu'au ${formaterDate(p.au)}`;
}

// Trois périodes au plus en clair, pour que la liste reste courte.
function resumePeriodes(periodes) {
  if (!periodes.length) return "toute l'année";
  const reste = periodes.length - 3;
  return periodes.slice(0, 3).map(periode).join(', ') + (reste > 0 ? ` et ${reste} autre${reste > 1 ? 's' : ''} période${reste > 1 ? 's' : ''}` : '');
}

// Bouton d'un horaire ou d'un calendrier (x) : identifiant visé dans data-<action> ; boutonIcone échappe le libellé.
const boutonLigne = (nomIcone, action, verbe, x) => boutonIcone(nomIcone, [verbe, x.titre ?? x.nom].join(' '))
  .replace('<button', `<button data-${action}="${echapperHtml(x.id)}"`);

function lignePlage(p) {
  return `<li class="ligne-dispo"><div class="ligne-dispo-texte"><strong>${echapperHtml(p.titre)}</strong>
      <span class="doux">${echapperHtml(p.jours.map((j) => JOURS[j - 1].slice(0, 3)).join(', '))} · ${echapperHtml(p.debut)} à ${echapperHtml(p.fin)}</span>
      <span class="doux">${echapperHtml(resumePeriodes(periodesDe(p)))}</span></div>
    ${boutonLigne('crayon', 'modifier', 'Modifier', p)}
    ${boutonLigne('fermer', 'supprimer', 'Supprimer', p)}</li>`;
}

function formulaire(p) {
  return `<form class="carte" id="form-plage" novalidate><h2>${p ? 'Modifier un horaire' : 'Ajouter un horaire'}</h2>
    <div class="champ"><label for="plage-titre">Nom</label><input id="plage-titre" maxlength="40" placeholder="Travail" value="${echapperHtml(p?.titre ?? '')}"></div>
    <div class="champ"><span class="etiquette-champ" id="etiquette-jours">Jours</span>
      <div class="choix-jours" role="group" aria-labelledby="etiquette-jours">
        ${JOURS.map((nom, i) => `<button type="button" class="filtre${p?.jours.includes(i + 1) ? ' actif' : ''}" data-jour="${i + 1}" aria-label="${nom}" aria-pressed="${Boolean(p?.jours.includes(i + 1))}">${nom.slice(0, 1)}</button>`).join('')}</div></div>
    <div class="deux-colonnes">
      <div class="champ"><label for="plage-debut">De</label><input type="time" id="plage-debut" value="${echapperHtml(p?.debut ?? '')}"></div>
      <div class="champ"><label for="plage-fin">À</label><input type="time" id="plage-fin" value="${echapperHtml(p?.fin ?? '')}"></div></div>
    <div class="champ" id="zone-periodes"></div>
    <div id="erreurs-plage" aria-live="polite"></div>
    <div class="pile"><button type="submit" class="bouton principal">${p ? 'Enregistrer les modifications' : 'Ajouter'}</button>
      ${p ? '<button type="button" class="bouton" id="annuler-plage">Annuler</button>' : ''}</div></form>`;
}

const dateHeure = (iso) => { const h = formaterHorodatage(iso); return `${h['jj/mm']} à ${h['hh:mm']}`; }; // texte, échappé à l'affichage

function ligneCalendrier(c) {
  const n = c.evenements.length;
  return `<li class="ligne-dispo"><div class="ligne-dispo-texte"><strong>${echapperHtml(c.nom)}</strong>
      <span class="doux">${n} créneau${n > 1 ? 'x' : ''} occupé${n > 1 ? 's' : ''} · ${c.lien ? 'mis à jour' : 'importé'} le ${echapperHtml(dateHeure(c.importe_le))}</span>
      ${c.lien ? '<span class="doux">Mise à jour automatique</span>' : ''}</div>
    ${c.captures ? boutonIcone('rafraichir', 'Ajouter des captures', { href: '#/importer-captures' }) : boutonLigne('rafraichir', 'maj', 'Mettre à jour', c)}
    ${boutonLigne('fermer', 'retirer', 'Supprimer', c)}</li>`;
}

// Fichiers choisis -> [{ nom, texte }] ; Google Agenda exporte une archive .zip qui contient un ou plusieurs .ics.
async function lireFichiers(fichiers) {
  const lus = [];
  for (const f of fichiers) {
    const octets = new Uint8Array(await f.arrayBuffer());
    if (estZip(f.name)) {
      const extrait = await extraireZip(octets, { formats: ['ics'], tailleMax: ICS_TAILLE_MAX });
      if (extrait.erreur) throw new Error(extrait.erreur);
      if (!extrait.fichiers.length) throw new Error("L'archive ne contient pas de calendrier .ics.");
      lus.push(...extrait.fichiers);
    } else lus.push({ nom: f.name, octets });
  }
  return lus.map((f) => {
    if (f.erreur) throw new Error(`${f.nom} : ${f.erreur}.`); // texte, pas du HTML : échappé par message()
    if (f.octets.length > ICS_TAILLE_MAX) throw new Error('Calendrier trop lourd (5 Mo au plus).');
    return { nom: f.nom, texte: new TextDecoder('utf-8').decode(f.octets) };
  });
}

export async function afficherDisponibilites(conteneur, segments = [], params = {}, { enEdition = null, info = '' } = {}) {
  const { plages, calendriers } = await lireDisponibilites();
  const editee = plages.find((p) => p.id === enEdition) ?? null;
  const recharger = (options) => afficherDisponibilites(conteneur, segments, params, options);

  conteneur.innerHTML = `<div class="entete entete-retour">${boutonIcone('retour', 'Retour', { href: '#/agenda?vue=semaine' })}
      <span class="titre-petit">Mes disponibilités</span><span class="espace-bouton"></span></div>
    <p class="doux">Ce que tu notes ici apparaît comme occupé dans ta semaine, pour caler tes séances autour.</p>
    <div id="info-dispo" aria-live="polite">${info}</div>
    <div class="carte"><h2>Travail et horaires fixes</h2>
      ${plages.length ? `<ul class="liste-dispo">${plages.map(lignePlage).join('')}</ul>` : '<p class="doux">Aucun horaire pour l\'instant.</p>'}</div>
    ${formulaire(editee)}
    <div class="carte"><h2>Calendriers</h2>
      ${calendriers.length ? `<ul class="liste-dispo">${calendriers.map(ligneCalendrier).join('')}</ul>` : '<p class="doux">Aucun calendrier pour l\'instant.</p>'}
      ${LIENS_DISPONIBLES ? `<form id="form-lien" novalidate>
        <div class="champ"><label for="lien-calendrier">Lien du calendrier</label>
          <input id="lien-calendrier" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://...">
          <div class="aide">Mis à jour tout seul. Nantes Université : ouvre la <a href="https://edt.univ-nantes.fr/polytech/gindex.html" target="_blank" rel="noopener noreferrer">liste des groupes de Polytech</a> (ou celle de ta composante), touche ton groupe, puis copie l'adresse de la page. Google Agenda : adresse secrète au format iCal, dans les paramètres de l'agenda.</div></div>
        <div id="erreur-lien" aria-live="polite"></div>
        <button type="submit" class="bouton principal">Suivre ce calendrier</button></form>` : ''}
      <input type="file" id="fichier-ics" class="lecteur" accept=".ics,.zip,text/calendar" multiple>
      <label class="bouton ecriture-label" for="fichier-ics">${icone('plus', 18)} Importer un calendrier (.ics ou .zip)</label>
      <a class="bouton ecriture-label" href="#/importer-captures">${icone('plus', 18)} Importer des captures d'écran</a>
      <details class="aide-dispo"><summary>Emploi du temps de Nantes Université</summary>
        <p class="doux">Ouvre ton groupe dans la version 1 de l'emploi du temps, télécharge le fichier du lien ICS, puis importe-le ici.</p>
        <p><a href="https://www.univ-nantes.fr/formation/scolarite-inscriptions/emplois-du-temps" target="_blank" rel="noopener noreferrer">Trouver mon emploi du temps</a></p></details>
      <details class="aide-dispo"><summary>Google Agenda</summary>
        <p class="doux">Sur ordinateur : Paramètres, Importer et exporter, Exporter. Importe ici le fichier .zip obtenu.</p></details>
      <p class="doux petit-texte">Un fichier est lu sur ton appareil et n'est envoyé nulle part. Il ne se met pas à jour tout seul : réimporte-le quand ton emploi du temps change.</p></div>`;

  const $ = (sel) => conteneur.querySelector(sel);
  $('.entete a').addEventListener('click', (ev) => { if (history.length > 1) { ev.preventDefault(); history.back(); } });
  if (editee) $('#form-plage').scrollIntoView({ block: 'center' });

  // F-150, F-156 : horaires et leurs périodes.
  const lirePeriodes = brancherPeriodes($('#zone-periodes'), editee ? periodesDe(editee) : [], jourISO());
  conteneur.querySelectorAll('[data-jour]').forEach((b) => b.addEventListener('click', () => {
    b.setAttribute('aria-pressed', String(b.classList.toggle('actif')));
  }));
  $('#form-plage').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const { plage, erreurs } = validerPlage({
      titre: $('#plage-titre').value, jours: [...conteneur.querySelectorAll('[data-jour].actif')].map((b) => b.dataset.jour),
      debut: $('#plage-debut').value, fin: $('#plage-fin').value, periodes: lirePeriodes(),
    });
    if (Object.keys(erreurs).length) { $('#erreurs-plage').innerHTML = message('erreur', Object.values(erreurs).join(' ')); return; }
    await enregistrerPlage(plage, editee?.id ?? null);
    recharger({ info: message('succes', 'Horaire enregistré.') });
  });
  $('#annuler-plage')?.addEventListener('click', () => recharger());
  conteneur.querySelectorAll('[data-modifier]').forEach((b) => b.addEventListener('click', () => recharger({ enEdition: b.dataset.modifier })));
  conteneur.querySelectorAll('[data-supprimer]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Supprimer cet horaire ?')) return;
    await supprimerPlage(b.dataset.supprimer);
    recharger();
  }));

  // F-151 : calendriers. "Mettre à jour" ouvre le même choix de fichier et remplace le calendrier touché.
  const champ = $('#fichier-ics');
  let aRemplacer = null;
  $('label[for="fichier-ics"]').addEventListener('click', () => { aRemplacer = null; });
  conteneur.querySelectorAll('[data-maj]').forEach((b) => b.addEventListener('click', async () => {
    const calendrier = calendriers.find((c) => c.id === b.dataset.maj);
    if (!calendrier?.lien) { aRemplacer = b.dataset.maj; champ.click(); return; }
    b.disabled = true;
    b.classList.add('tourne');
    try {
      await actualiserCalendrier(calendrier);
      if (b.isConnected) recharger({ info: message('succes', 'Calendrier à jour.') });
    } catch (e) {
      b.disabled = false;
      b.classList.remove('tourne');
      if (b.isConnected) $('#info-dispo').innerHTML = message('erreur', e.message);
    }
  }));
  // F-154 : nouveau calendrier suivi par un lien.
  $('#form-lien')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const { lien, erreur } = lireLienCalendrier($('#lien-calendrier').value);
    if (erreur) { $('#erreur-lien').innerHTML = message('erreur', erreur); return; }
    const bouton = $('#form-lien button');
    bouton.disabled = true;
    $('#erreur-lien').innerHTML = message('info', 'Lecture du calendrier...'); // ENF-10
    try {
      const n = await suivreCalendrier(lien);
      if (bouton.isConnected) recharger({ info: message('succes', `Calendrier suivi : ${n} créneau${n > 1 ? 'x' : ''} occupé${n > 1 ? 's' : ''}.`) });
    } catch (e) {
      bouton.disabled = false;
      if (bouton.isConnected) $('#erreur-lien').innerHTML = message('erreur', e.message);
    }
  });
  champ.addEventListener('change', async () => {
    if (!champ.files.length) return;
    $('#info-dispo').innerHTML = message('info', 'Lecture du calendrier...'); // ENF-10
    try {
      const fichiers = await lireFichiers([...champ.files]);
      if (aRemplacer && fichiers.length > 1) throw new Error('Choisis un seul calendrier pour cette mise à jour.');
      const lus = fichiers.map((f) => ({ f, r: lireIcs(f.texte, periodeImport(jourISO())) }));
      const refuse = lus.find((x) => x.r.erreur);
      if (refuse) throw new Error(refuse.r.erreur); // rien n'est enregistré si un fichier est refusé
      let total = 0;
      let nonLus = 0;
      for (const { f, r } of lus) {
        await enregistrerCalendrier({ nom: nomCalendrier(f.nom, r.nom), evenements: r.creneaux }, aRemplacer);
        total += r.creneaux.length;
        nonLus += r.nonLus;
      }
      recharger({
        info: message('succes', `Calendrier importé : ${total} créneau${total > 1 ? 'x' : ''} occupé${total > 1 ? 's' : ''}.`)
          + (nonLus ? message('info', `${nonLus} événement${nonLus > 1 ? 's' : ''} avec une date ou une répétition inhabituelle : vérifie ta semaine.`) : ''),
      });
    } catch (e) {
      $('#info-dispo').innerHTML = message('erreur', e?.message ?? 'Fichier illisible.');
      $('#info-dispo').scrollIntoView({ block: 'center' });
      champ.value = '';
    }
  });
  conteneur.querySelectorAll('[data-retirer]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm("Retirer ce calendrier de l'appli ? L'original n'est pas touché.")) return;
    await supprimerCalendrier(b.dataset.retirer);
    recharger();
  }));
}
