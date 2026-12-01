// Écran E-15 "Coach" (lot LCO : F-140 à F-144, D-52) : forme et charge d'un athlète que je coache, alertes de surcharge,
// ses séances à venir et le bouton pour lui en programmer une (éditeur E-05 avec ?athlete=ID).
// Route : #/coach?athlete=ID (ID vérifié, D-21). Affiché depuis le cache, puis mis à jour si besoin (5.5, ENF-11).

import { lireAthletesEnCache, rafraichirAthletes, lireTableauEnCache, rafraichirTableau } from '../api/coach.js';
import { idAthleteValide, chargesParSemaine, alertesCoach } from '../logique/coach.js';
import { periodeForme, serieForme, echelleForme, cheminForme, resumeForme, phraseForme } from '../logique/forme.js';
import { estPerime } from '../logique/activites.js';
import { jourISO } from '../logique/dates.js';
import { MESSAGES } from '../logique/messages.js';
import { echapperHtml, formaterDate, formaterEntier, formaterJourMois } from '../logique/format.js';
import {
  bandeauHorsLigne, message, messageErreurApi, squelette, boutonIcone, carteSeancePrevue, flecheLien,
} from './composants.js';

const LARGEUR = 300;
const HAUTEUR = 110;

const signe = (n) => `${n > 0 ? '+' : n < 0 ? '&minus;' : ''}${formaterEntier(Math.abs(n))}`;

// Aucun athlète : ce que l'athlète doit faire dans Intervals.icu (prérequis du lot LCO).
function carteSansAthlete() {
  return `<div class="carte"><div class="etiquette-carte">Aucun athlète</div>
    <p>Pour apparaître ici, ton athlète doit, dans ses réglages Intervals.icu :</p>
    <ol class="liste-etapes"><li>te désigner comme coach ;</li><li>autoriser l'accès API à ses coachs ;</li>
      <li>connecter sa montre avec l'envoi des séances prévues.</li></ol>
    <p class="doux">Puis rafraîchis cet écran.</p></div>`;
}

// F-141 : forme du jour et courbes CTL / ATL sur 6 semaines.
function carteForme(formes, jour) {
  const periode = periodeForme('6s', jour);
  const serie = serieForme(formes, periode);
  const r = resumeForme(serie);
  if (!r) return '<div class="carte"><div class="etiquette-carte">Forme</div><p class="doux">Pas encore de données de forme.</p></div>';
  const e = echelleForme(serie.flatMap((f) => [f.ctl, f.atl]));
  return `<div class="carte carte-forme"><div class="etiquette-carte">Forme au ${formaterJourMois(r.derniere.date)}</div>
    <div class="forme-valeur"><span class="chiffre-forme"><span class="lecteur">Fraîcheur (TSB) : </span>${signe(r.derniere.tsb)}</span>
      <span class="phrase-forme">${phraseForme(r.derniere.tsb)}</span></div>
    <p class="doux"><abbr title="Forme de fond">CTL</abbr> ${formaterEntier(r.derniere.ctl)} · <abbr title="Fatigue récente">ATL</abbr> ${formaterEntier(r.derniere.atl)}</p>
    <div class="legende-forme"><span class="legende-ctl">CTL (42 j)</span><span class="legende-atl">ATL (7 j)</span></div>
    <svg class="graphique-coach" viewBox="0 0 ${LARGEUR} ${HAUTEUR}" preserveAspectRatio="none" role="img"
      aria-label="CTL (trait plein) et ATL (pointillés) des 6 dernières semaines">
      <path class="trait-atl" d="${cheminForme(serie, 'atl', periode, e, LARGEUR, HAUTEUR)}"></path>
      <path class="trait-ctl" d="${cheminForme(serie, 'ctl', periode, e, LARGEUR, HAUTEUR)}"></path></svg></div>`;
}

// F-142 : charge par semaine (réalisé plein, prévu hachuré), en proportion de la plus grosse semaine.
function carteCharges(semaines) {
  const max = Math.max(1, ...semaines.map((s) => s.realisee + s.prevue));
  const libelle = { passee: '', 'en-cours': ' · en cours', suivante: ' · à venir' };
  const lignes = semaines.map((s) => {
    const pctR = Math.round((s.realisee / max) * 100);
    const pctP = Math.round((s.prevue / max) * 100);
    const texte = s.prevue ? `${formaterEntier(s.realisee)} + ${formaterEntier(s.prevue)} prévu` : formaterEntier(s.realisee);
    return `<li class="semaine-charge semaine-${s.statut}"><span class="semaine-libelle">${formaterJourMois(s.lundi)}${libelle[s.statut]}</span>
      <span class="barre-charge"><span class="barre-remplie barre-realisee" data-pct="${pctR}"></span><span class="barre-remplie barre-prevue" data-pct="${pctP}"></span></span>
      <span class="semaine-valeur">${texte}</span></li>`;
  }).join('');
  return `<div class="carte"><div class="etiquette-carte">Charge par semaine</div><ul class="liste-charges">${lignes}</ul>
    <p class="doux petit-texte">Charge d'Intervals.icu ; prévu = charge estimée des séances programmées.</p></div>`;
}

// F-144 : séances à venir dans son calendrier, ouvertes dans l'éditeur pour cet athlète.
function carteAVenir(prevues, athleteId) {
  const liste = prevues.length
    ? prevues.map((s) => carteSeancePrevue(s, { href: `#/seance/${encodeURIComponent(s.id)}?athlete=${encodeURIComponent(athleteId)}`, mention: formaterDate(s.date) })).join('')
    : '<div class="carte"><p class="doux">Aucune séance prévue d\'ici la fin de la semaine prochaine.</p></div>';
  return `<h2 class="titre-section">Ses séances à venir</h2>${liste}`;
}

function rendreTableau(donnees, athleteId, nom) {
  const semaines = chargesParSemaine({ realisees: donnees.realisees, prevues: donnees.prevues.filter((s) => !s.objectif), jour: donnees.jour });
  const tsb = resumeForme(serieForme(donnees.formes, periodeForme('6s', donnees.jour)))?.derniere.tsb ?? null;
  const alertes = alertesCoach({ semaines, tsb });
  return `${alertes.map((a) => message('erreur', a)).join('')}
    <a class="bouton principal bouton-large" href="#/seance/nouvelle?athlete=${encodeURIComponent(athleteId)}">Programmer une séance pour ${echapperHtml(nom)}</a>
    ${carteForme(donnees.formes, donnees.jour)}${carteCharges(semaines)}${carteAVenir(donnees.prevues, athleteId)}`;
}

// Largeur des barres (CSP : pas de style inline dans le HTML ; element.style est permis).
function appliquerBarres(zone) {
  zone.querySelectorAll('.barre-remplie').forEach((b) => { b.style.width = `${b.dataset.pct}%`; });
}

// Erreur d'accès aux données de l'athlète : M-09 (il doit me désigner comme coach et autoriser l'accès API).
function messageErreurCoach(e) {
  return e?.type === 'IDENTIFIANTS' && e.statut === 403 ? message('erreur', MESSAGES['M-09']) : messageErreurApi(e);
}

export async function afficherCoach(conteneur, segments, params = {}) {
  const jour = jourISO();
  conteneur.innerHTML = `
    <div class="entete entete-retour">${boutonIcone('retour', 'Retour', { href: '#/profil' })}
      <span class="titre-petit">Coach</span>${boutonIcone('rafraichir', 'Rafraîchir', { id: 'rafraichir' })}</div>
    <nav class="onglets-vue masque" id="athletes" aria-label="Athlète"></nav>
    <div id="etat"></div>
    <div id="coach">${squelette()}${squelette()}</div>`;
  const $ = (sel) => conteneur.querySelector(sel);
  $('.entete a').addEventListener('click', (ev) => { if (history.length > 1) { ev.preventDefault(); history.back(); } });
  const zone = $('#coach');
  let athletes = null;
  let athlete = null;
  let donnees = null;

  // Onglets des athlètes (seulement s'il y en a plusieurs) ; l'athlète de l'adresse, sinon le premier.
  function choisirAthlete() {
    const demande = idAthleteValide(params.athlete);
    athlete = athletes.find((a) => a.id === demande) ?? athletes[0] ?? null;
    $('#athletes').innerHTML = athletes.length > 1
      ? athletes.map((a) => `<a href="#/coach?athlete=${encodeURIComponent(a.id)}" class="${a === athlete ? 'actif' : ''}" ${a === athlete ? 'aria-current="page"' : ''}>${echapperHtml(a.nom)}</a>`).join('')
      : '';
    $('#athletes').classList.toggle('masque', athletes.length < 2);
  }

  function afficher() {
    zone.innerHTML = rendreTableau(donnees, athlete.id, athlete.nom);
    appliquerBarres(zone);
  }

  async function rafraichir() {
    const bouton = $('#rafraichir');
    bouton?.classList.add('tourne');
    try {
      athletes = (await rafraichirAthletes()).donnees;
      if (!conteneur.contains(zone)) return; // écran quitté entre-temps
      choisirAthlete();
      if (!athlete) { zone.innerHTML = carteSansAthlete(); $('#etat').innerHTML = ''; return; }
      const frais = await rafraichirTableau(athlete.id, jour);
      if (!conteneur.contains(zone)) return;
      donnees = { ...frais.donnees, charge_le: frais.charge_le };
      $('#etat').innerHTML = '';
      afficher();
    } catch (e) {
      if (!conteneur.contains(zone)) return;
      if (donnees && e.type === 'RESEAU') {
        $('#etat').innerHTML = bandeauHorsLigne(donnees.charge_le); // ENF-06
      } else {
        $('#etat').innerHTML = messageErreurCoach(e);
        if (!donnees) zone.innerHTML = '<div class="pile"><button type="button" class="bouton" id="reessayer">Réessayer</button></div>';
        $('#reessayer')?.addEventListener('click', () => { zone.innerHTML = squelette(); rafraichir(); });
      }
    } finally {
      bouton?.classList.remove('tourne');
    }
  }

  $('#rafraichir').addEventListener('click', rafraichir);

  // 5.5 : cache d'abord (liste des athlètes et tableau du jour), puis mise à jour si besoin.
  const cacheAthletes = await lireAthletesEnCache();
  if (cacheAthletes) {
    athletes = cacheAthletes.donnees;
    choisirAthlete();
    const cache = athlete ? await lireTableauEnCache(athlete.id) : null;
    if (cache && cache.donnees.jour === jour) {
      donnees = { ...cache.donnees, charge_le: cache.charge_le };
      afficher();
      if (!estPerime(cache.charge_le) && !estPerime(cacheAthletes.charge_le)) return;
    }
  }
  await rafraichir();
}

// Carte du Profil (F-141) : affichée seulement si j'ai au moins un athlète ; rien en cas d'erreur.
export async function carteCoachProfil() {
  let cache = await lireAthletesEnCache();
  if (!cache || estPerime(cache.charge_le, Date.now() - 55 * 60 * 1000)) {
    try { cache = await rafraichirAthletes(); } catch { /* hors ligne ou accès refusé : on garde le cache */ }
  }
  const athletes = cache?.donnees ?? [];
  if (!athletes.length) return '';
  return `<a class="carte carte-lien" href="#/coach"><div class="etiquette-carte">Coach</div>${flecheLien()}
    <p class="doux">Forme, charge et séances de ${echapperHtml(athletes.map((a) => a.nom).join(', '))}.</p></a>`;
}
