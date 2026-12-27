// Répartition d'un plan semaine par semaine (F-136) : chaque séance à son jour et à son heure, à côté des créneaux occupés de
// Mes disponibilités, modifiable pour une semaine ou pour tout le bloc. Sert à l'import d'un plan (E-18) et à l'écran E-20
// "Répartition", qui revoit un plan déjà enregistré.

import { lireObjectif } from '../api/objectif.js';
import { lirePreparation, modifierPreparation } from '../api/preparation.js';
import { lireAlluresSeuil } from '../api/profil.js';
import { lireDisponibilites, actualiserCalendriers } from '../api/disponibilites.js';
import { repartition, bilanRepartition, placerSurCreneauxLibres, creneauxPour } from '../logique/repartition.js';
import { blocsVides, modifierEmplacement, modifierSemaine, retirerEmplacement, limiteDuPlan, ErreurPosition } from '../logique/blocs.js';
import { reglagesPourObjectif } from '../logique/plan.js';
import { occupationsDuJour, aDesDisponibilites } from '../logique/disponibilites.js';
import { ajouterJours, jourISO } from '../logique/dates.js';
import { echapperHtml, formaterDureeLongue } from '../logique/format.js';
import { bandeJour, placerBande } from './emploi-du-temps.js';
import { iconeSport } from './icones.js';
import { message, messageErreurApi, squelette, boutonIcone, groupeChoix, brancherChoix, pastilleSport, surveillerReseau } from './composants.js';

const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const jjmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
const gene = (s) => s.genes.length > 0 || s.sansPlace;

// Disponibilités à jour : calendriers suivis rechargés s'ils datent (F-154), sans attendre plus de 4 s.
export async function disponibilitesAJour() {
  await Promise.race([actualiserCalendriers().catch(() => false), new Promise((fin) => { setTimeout(fin, 4000); })]);
  return lireDisponibilites();
}

// La semaine en un coup d'oeil : une colonne par jour, une icône par séance.
function bandeSemaine(s) {
  return `<span class="bande-semaine" aria-hidden="true">${JOURS.map((nom, i) => `<span class="jour-bande"><span>${nom.slice(0, 1)}</span>
    ${s.seances.filter((x) => x.jour === i + 1 && !x.retiree).map((x) => `<span class="puce-seance sport-${x.sport}${gene(x) ? ' chevauche' : ''}">${iconeSport(x.sport, 16)}</span>`).join('')}</span>`).join('')}</span>`;
}

function ligneSeance(x, ouverte) {
  const notes = [];
  if (x.retiree) notes.push('Retirée cette semaine');
  else {
    if (x.genes.length) notes.push(`Sur un créneau occupé : ${x.genes.join(', ')}`);
    if (x.sansPlace) notes.push('Aucun créneau libre assez long ce jour-là');
    if (x.prevu) notes.push(`Au départ ${JOURS[x.prevu.jour - 1].toLowerCase()}${x.prevu.heure ? ` ${x.prevu.heure}` : ''}`); // texte, pas du HTML : échappé plus bas
  }
  return `<li><button type="button" class="ligne-repartition${x.retiree ? ' retiree' : ''}" data-seance="${x.emplacement}" aria-expanded="${ouverte}">
      ${pastilleSport(x.sport)}<span class="heure-repartition">${echapperHtml(x.heure ?? '--:--')}</span>
      <span class="seance-type-titre">${echapperHtml(x.titre)}</span><span class="doux">${x.duree_s ? echapperHtml(formaterDureeLongue(x.duree_s)) : ''}</span>
      ${notes.length ? `<span class="note-repartition${gene(x) ? ' alerte' : ''}">${echapperHtml(notes.join(' · '))}</span>` : ''}</button>
    ${ouverte ? '<div class="edition-repartition" id="edition-repartition"></div>' : ''}</li>`;
}

// Affiche la répartition dans "zone". donnees : { seances, blocs, reference?, reglages, dateCourse, allures, disponibilites,
// aujourdhui, sansPlace? } (logique/repartition.js). surChange(blocs) est appelé après chaque modification.
export function monterRepartition(zone, donnees, surChange) {
  let { blocs } = donnees;
  let semaineOuverte = null; // lundi
  let seanceOuverte = null; // rang de l'emplacement
  let { sansPlace = 0 } = donnees; // séances que le placement automatique n'a pas pu mettre ailleurs
  const { disponibilites } = donnees;
  const occupe = aDesDisponibilites(disponibilites);
  const limite = limiteDuPlan(donnees.reglages, donnees.dateCourse);

  const changer = (nouveaux) => { blocs = nouveaux; surChange(blocs); dessiner(); };

  function dessiner() {
    const semaines = repartition({ ...donnees, blocs });
    const bilan = bilanRepartition(semaines);
    const etat = [];
    if (!occupe) etat.push(message('info', "Tu n'as pas encore indiqué tes créneaux indisponibles : le plan ne peut pas en tenir compte.", '<a href="#/disponibilites">Les ajouter</a>'));
    else if (bilan.genees) etat.push(message('erreur', `${pluriel(bilan.genees, 'séance')} sur ${bilan.total} ${bilan.genees > 1 ? 'tombent' : 'tombe'} sur un créneau occupé${sansPlace ? " : pas de créneau libre assez long cette semaine-là. Change l'heure ou retire la séance" : ''}.`));
    else if (bilan.total) etat.push(message('succes', 'Aucune séance sur un créneau occupé.'));
    if (occupe && bilan.deplacees) etat.push(`<p class="doux">${pluriel(bilan.deplacees, 'séance')} ${bilan.deplacees > 1 ? 'ont' : 'a'} un autre horaire que celui prévu au départ.</p>`);
    zone.innerHTML = `<div aria-live="polite">${etat.join('')}</div>
      ${occupe && bilan.genees > sansPlace ? '<button type="button" class="bouton" id="replacer">Replacer sur mes créneaux libres</button>' : ''}
      <p class="doux">Touche une semaine, puis une séance pour changer son jour ou son heure.</p>
      <div class="liste-repartition">${semaines.map((s) => {
    const ouverte = s.lundi === semaineOuverte;
    const nb = s.seances.filter((x) => !x.retiree && gene(x)).length;
    return `<section class="semaine-repartition"><button type="button" class="tete-repartition" data-semaine="${s.lundi}" aria-expanded="${ouverte}">
        <span class="semaine-texte"><span><strong>${jjmm(s.lundi)} au ${jjmm(ajouterJours(s.lundi, 6))}</strong> <span class="doux">${echapperHtml(s.nomBloc)}${s.type === 'COUPURE' ? ' · Coupure' : ''}</span></span>
          <span>${echapperHtml(formaterDureeLongue(s.total_s))}</span></span>
        ${bandeSemaine(s)}${nb ? `<span class="note-repartition alerte">${pluriel(nb, 'séance')} à revoir</span>` : ''}</button>
      ${ouverte ? `<div class="jours-repartition">${JOURS.map((nom, i) => {
      const date = ajouterJours(s.lundi, i);
      const siennes = s.seances.filter((x) => x.jour === i + 1);
      const pris = occupationsDuJour(disponibilites, date).map((o) => `${o.debut} à ${o.fin}`);
      if (!siennes.length && !pris.length) return '';
      return `<div class="jour-repartition"><h3>${nom} ${jjmm(date)}</h3>${pris.length ? `<p class="doux">Occupé ${echapperHtml(pris.join(', '))}</p>` : ''}
          ${siennes.length ? `<ul>${siennes.map((x) => ligneSeance(x, x.emplacement === seanceOuverte)).join('')}</ul>` : ''}</div>`;
    }).join('')}</div>` : ''}</section>`;
  }).join('')}</div>`;

    zone.querySelector('#replacer')?.addEventListener('click', () => {
      const r = placerSurCreneauxLibres({ ...donnees, blocs });
      sansPlace = r.sansPlace;
      changer(r.blocs);
    });
    zone.querySelectorAll('[data-semaine]').forEach((b) => b.addEventListener('click', () => {
      semaineOuverte = semaineOuverte === b.dataset.semaine ? null : b.dataset.semaine;
      seanceOuverte = null;
      dessiner();
      zone.querySelector(`[data-semaine="${b.dataset.semaine}"]`)?.focus({ preventScroll: true });
    }));
    zone.querySelectorAll('[data-seance]').forEach((b) => b.addEventListener('click', () => {
      const n = Number(b.dataset.seance);
      seanceOuverte = seanceOuverte === n ? null : n;
      dessiner();
      zone.querySelector(`[data-seance="${n}"]`)?.focus({ preventScroll: true });
    }));
    const semaine = semaines.find((s) => s.lundi === semaineOuverte);
    const seance = semaine?.seances.find((x) => x.emplacement === seanceOuverte);
    if (seance) editer(zone.querySelector('#edition-repartition'), semaine, seance);
  }

  // Jour, heure et créneaux libres d'une séance ; portée : cette semaine, ou toutes celles du bloc.
  function editer(cadre, semaine, seance) {
    const { bloc, lundi } = semaine;
    const n = seance.emplacement;
    const fermer = (nouveaux) => { seanceOuverte = null; sansPlace = 0; changer(nouveaux); };
    if (seance.retiree) {
      cadre.innerHTML = '<button type="button" class="bouton" id="remettre">Remettre cette séance</button>';
      cadre.querySelector('#remettre').addEventListener('click', () => fermer(modifierSemaine(blocs, bloc, n, lundi, null)));
      return;
    }
    let { jour } = seance;
    let heure = seance.heure ?? '';
    let partout = false;
    cadre.innerHTML = `<div class="champ"><span class="etiquette-champ" id="etiquette-jour-rep">Jour</span>
        <div class="choix-jours" role="group" aria-labelledby="etiquette-jour-rep">${JOURS.map((nom, i) => `<button type="button" class="filtre" data-jour="${i + 1}" aria-label="${nom}"
          ${ajouterJours(lundi, i) >= limite ? 'disabled' : ''}>${nom.slice(0, 1)}</button>`).join('')}</div></div>
      ${seance.sport === 'REPOS' ? '' : `<div class="champ"><label for="heure-rep">Heure</label><input type="time" id="heure-rep" value="${echapperHtml(heure)}"></div><div id="journee-rep"></div>`}
      ${groupeChoix('portee-rep', 'Appliquer à', [{ valeur: 'SEMAINE', libelle: 'Cette semaine' }, { valeur: 'BLOC', libelle: 'Toutes les semaines du bloc' }], 'SEMAINE')}
      <div id="erreur-rep" aria-live="polite"></div>
      <div class="pile"><button type="button" class="bouton principal" id="appliquer-rep">Appliquer</button>
        <button type="button" class="bouton danger" id="retirer-rep">Retirer cette séance</button></div>`;
    const $ = (sel) => cadre.querySelector(sel);
    const journee = () => {
      cadre.querySelectorAll('[data-jour]').forEach((b) => {
        const actif = Number(b.dataset.jour) === jour;
        b.classList.toggle('actif', actif);
        b.setAttribute('aria-pressed', String(actif));
      });
      if (!$('#journee-rep')) return;
      const date = ajouterJours(lundi, jour - 1);
      const libres = creneauxPour(disponibilites, date, seance.duree_s);
      $('#journee-rep').innerHTML = `${bandeJour(occupationsDuJour(disponibilites, date), { sport: seance.sport, heure: heure || null, duree_s: seance.duree_s })}
        ${occupe ? `<p class="etiquette-champ">${libres.length ? 'Créneaux libres assez longs' : 'Aucun créneau libre assez long ce jour-là'}</p>
        <div class="choix-semaine">${libres.map((l) => `<button type="button" class="filtre" data-libre="${echapperHtml(l.debut)}">${echapperHtml(l.debut)} à ${echapperHtml(l.fin)}</button>`).join('')}</div>` : ''}`;
      placerBande($('#journee-rep'));
      cadre.querySelectorAll('[data-libre]').forEach((b) => b.addEventListener('click', () => { heure = b.dataset.libre; $('#heure-rep').value = heure; journee(); }));
    };
    journee();
    cadre.querySelectorAll('[data-jour]').forEach((b) => b.addEventListener('click', () => { jour = Number(b.dataset.jour); journee(); }));
    $('#heure-rep')?.addEventListener('change', (ev) => { heure = ev.target.value; journee(); });
    brancherChoix(cadre, (champ, valeur) => {
      partout = valeur === 'BLOC';
      if (!valeur) cadre.querySelector('[data-valeur="SEMAINE"]').setAttribute('aria-checked', 'true'); // un second appui ne laisse pas le choix vide
    });
    $('#appliquer-rep').addEventListener('click', () => {
      const place = { jour, heure: HEURE.test(heure) ? heure : null };
      fermer(partout ? modifierEmplacement(blocs, bloc, n, place) : modifierSemaine(blocs, bloc, n, lundi, place));
    });
    $('#retirer-rep').addEventListener('click', () => {
      if (!partout) { fermer(modifierSemaine(blocs, bloc, n, lundi, { retiree: true })); return; }
      const nouveaux = retirerEmplacement(blocs, bloc, n);
      if (blocsVides(nouveaux, donnees.seances, donnees.allures).includes(bloc)) { $('#erreur-rep').innerHTML = message('erreur', "C'est la seule séance de ce bloc : elle ne peut pas être retirée partout."); return; }
      if (donnees.reference) donnees.reference = retirerEmplacement(donnees.reference, bloc, n); // mêmes rangs des deux côtés
      fermer(nouveaux);
    });
  }

  dessiner();
}

// --- E-20 : revoir la répartition du plan enregistré, par exemple quand l'emploi du temps change ---

export async function afficherRepartition(conteneur, segments = [], params = {}) {
  conteneur.innerHTML = `<div class="entete entete-retour">${boutonIcone('retour', 'Retour', { href: '#/objectif?voir=apercu' })}
    <span class="titre-petit">Répartition des semaines</span><span class="espace-bouton"></span></div>
    <div id="ecran-repartition">${squelette()}</div>`;
  const zone = conteneur.querySelector('#ecran-repartition');
  let objectif;
  let preparation;
  let allures;
  let disponibilites;
  try {
    [objectif, preparation, allures, disponibilites] = await Promise.all([lireObjectif(), lirePreparation(), lireAlluresSeuil(), disponibilitesAJour()]);
  } catch (e) {
    if (!zone.isConnected) return;
    zone.innerHTML = `${messageErreurApi(e)}<div class="pile"><button type="button" class="bouton" id="reessayer">Réessayer</button></div>`;
    zone.querySelector('#reessayer').addEventListener('click', () => afficherRepartition(conteneur, segments, params));
    return;
  }
  if (!zone.isConnected) return;
  const { seances, blocs } = preparation;
  if (!objectif || !blocs?.length || blocsVides(blocs, seances, allures).length) {
    zone.innerHTML = `<div class="carte">${message('info', "Il faut un objectif et des blocs avec des séances pour répartir le plan dans tes semaines.")}
      <a class="bouton principal" href="#/objectif">Objectif et plan</a></div>`;
    return;
  }
  zone.innerHTML = `<div id="hors-ligne-repartition"></div><div class="carte" id="carte-repartition"></div>
    <div class="carte"><div id="resultat-repartition" aria-live="polite"></div>
      <div class="pile"><button type="button" class="bouton principal" id="enregistrer-repartition" disabled>Enregistrer la répartition</button></div></div>`;
  const bouton = zone.querySelector('#enregistrer-repartition');
  const resultat = zone.querySelector('#resultat-repartition');
  let nouveaux = blocs;
  const maj = () => { bouton.disabled = !navigator.onLine || nouveaux === blocs; };
  monterRepartition(zone.querySelector('#carte-repartition'), {
    seances, blocs, reglages: reglagesPourObjectif(preparation.reglages, objectif), dateCourse: objectif.date, allures, disponibilites, aujourdhui: jourISO(),
  }, (b) => { nouveaux = b; resultat.innerHTML = ''; maj(); });
  surveillerReseau(zone, zone.querySelector('#hors-ligne-repartition'), []); // ENF-07
  const suivre = () => {
    if (zone.isConnected) { maj(); return; }
    window.removeEventListener('online', suivre);
    window.removeEventListener('offline', suivre);
  };
  window.addEventListener('online', suivre);
  window.addEventListener('offline', suivre);
  bouton.addEventListener('click', async () => {
    bouton.disabled = true;
    resultat.innerHTML = message('info', 'Enregistrement...'); // ENF-10
    try {
      await modifierPreparation((p) => {
        if (JSON.stringify(p.blocs) !== JSON.stringify(blocs)) throw new ErreurPosition(); // changé sur un autre appareil
        return { reglages: p.reglages, blocs: nouveaux };
      });
      zone.innerHTML = `<div class="carte">${message('succes', 'Répartition enregistrée.')}
        <p>Envoie à nouveau le plan pour mettre ton calendrier et ta montre à jour.</p>
        <a class="bouton principal" href="#/objectif?voir=apercu">Vérifier et envoyer</a></div>`;
      window.scrollTo(0, 0);
    } catch (e) { resultat.innerHTML = messageErreurApi(e); maj(); }
  });
}
