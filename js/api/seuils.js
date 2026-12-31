// Données de l'écran Seuils et zones (lot LS : F-170, D-83).
// Intervals.icu fournit la liste des séances des 12 derniers mois et leurs flux (GET /activity/{id}/streams.json) ; pour
// chaque séance, seul un résumé léger est gardé (`seuils:{id}`), le détail est jeté. Rien n'est écrit dans Intervals.icu.

import { requeteAvecReprise, pauseEntreRequetes } from './client.js';
import { lireCache, ecrireCache } from '../cache/stockage.js';
import { convertirFlux } from './activites.js';
import { CHAMPS_CHARGE, convertirSeanceCharge } from './charge.js';
import { VERSION_SEUILS, PARAMS, resumeSeuils } from '../logique/seuils.js';
import { estPerime } from '../logique/activites.js';
import { jourISO, ajouterJours } from '../logique/dates.js';

const JOURS = 365;
const DEBUT = '2000-01-01'; // tout l'historique (D-85)
const LOTS_EN_ECHEC = 3; // plus de réseau : on arrête de télécharger, le reste est repris la fois suivante
const fluxUtiles = (sport) => ['time', 'heartrate', PARAMS[sport].flux, ...(sport === 'CAP' ? ['altitude', 'cadence'] : [])];

// Résumé d'une séance : relu en cache, sinon calculé à partir de ses flux (ceux déjà gardés pour les graphiques, sinon
// téléchargés). null si la séance n'a ni FC ni intensité. Lève l'erreur si le téléchargement échoue.
async function resumeSeance(s, telecharger = true) {
  const cle = `seuils:${s.id}`;
  const deja = await lireCache(cle);
  if (deja?.donnees?.version === VERSION_SEUILS) return deja.donnees.resume;
  if (!telecharger) throw new Error('Téléchargement arrêté');
  const types = fluxUtiles(s.sport).filter((t) => s.flux.includes(t));
  let resume = null;
  if (types.some((t) => t === 'heartrate' || t === PARAMS[s.sport].flux)) {
    const garde = await lireCache(`flux:${s.id}`);
    const flux = garde?.donnees ?? convertirFlux(await requeteAvecReprise(`/activity/${encodeURIComponent(s.id)}/streams.json`, { types: types.join(',') }));
    resume = resumeSeuils(flux, s.sport);
  }
  await ecrireCache(cle, { version: VERSION_SEUILS, resume });
  return resume;
}

// Séances des 12 derniers mois, ou depuis la première si complet (choix gardé ensuite, D-85), avec leur résumé :
// { seances: [{ id, date, sport, resume }], echecs, complet, charge_le, horsLigne }.
// Au plus deux téléchargements à la fois (D-49) ; une séance qui échoue est passée et reprise au prochain calcul.
export async function seancesPourSeuils({ forcer = false, complet: demande = false, surProgres = null } = {}) {
  const cache = await lireCache('seuils');
  const complet = demande || Boolean(cache?.donnees.complet);
  if (cache && !forcer && complet === Boolean(cache.donnees.complet) && !estPerime(cache.charge_le)) return { ...cache.donnees, charge_le: cache.charge_le };
  try {
    const jour = jourISO();
    const bruts = await requeteAvecReprise('/athlete/0/activities', {
      oldest: complet ? DEBUT : ajouterJours(jour, -(JOURS - 1)), newest: `${jour}T23:59:59`, fields: CHAMPS_CHARGE.join(','),
    });
    const liste = (bruts ?? []).filter((b) => b?.start_date_local).map((b) => convertirSeanceCharge(b)).filter((s) => PARAMS[s.sport]);
    const seances = [];
    let echecs = 0;
    let suite = 0; // lots en échec d'affilée
    for (let i = 0; i < liste.length; i += 2) {
      const lot = liste.slice(i, i + 2);
      let telecharge = false;
      const avant = echecs;
      const continuer = suite < LOTS_EN_ECHEC;
      await Promise.all(lot.map(async (s) => {
        try {
          if ((await lireCache(`seuils:${s.id}`))?.donnees?.version !== VERSION_SEUILS) telecharge = continuer;
          seances.push({ id: s.id, date: s.date, sport: s.sport, resume: await resumeSeance(s, continuer) });
        } catch (e) {
          if (e.type === 'IDENTIFIANTS') throw e;
          echecs += 1;
        }
      }));
      if (telecharge) {
        suite = echecs > avant ? suite + 1 : 0;
        surProgres?.(Math.min(i + 2, liste.length), liste.length);
        await pauseEntreRequetes();
      }
    }
    const donnees = { seances, echecs, complet };
    await ecrireCache('seuils', donnees);
    return { ...donnees, charge_le: (await lireCache('seuils')).charge_le };
  } catch (e) {
    if (cache && e.type !== 'IDENTIFIANTS') return { ...cache.donnees, charge_le: cache.charge_le, horsLigne: true };
    throw e;
  }
}
