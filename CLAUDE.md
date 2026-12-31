# CLAUDE.md : Application d'entraînement tous sports connectée à Intervals.icu

> **Ce fichier est la référence du projet (CDC v2.0).** Il contient le cahier des charges, le découpage en lots et les règles de développement.
> Toute modification du périmètre est notée dans le **journal des décisions** (section 10).
> La v2.0 remplace la v1.0 (application 100 % locale à saisie manuelle), abandonnée le 22/11/2026 (D-01).

---

## 0. Règles pour l'assistant (à lire en premier)

### 0.1 Méthode
- **Langue** : réponses, commentaires de code et interface en **français**.
- **Code** : modifier **directement les fichiers du projet**. Ne pas recopier les fichiers dans la conversation.
- **Périmètre** : ne coder **que le lot en cours** (section 9). Ne rien ajouter qui ne soit pas dans ce document. Une idée hors périmètre se propose à la fin de la tâche, elle ne se code pas.
- **Traçabilité** : chaque fonction codée renvoie à son identifiant (F-xx, ENF-xx, C-xx) dans un commentaire.
- **Liberté technique** : à l'intérieur de ce cadre, l'assistant choisit librement l'organisation du code, les noms, les détails de design et les tests. Il ne demande pas la permission pour ces choix.
- **Blocage** : en cas de vrai doute fonctionnel (pas technique), s'arrêter et poser la question plutôt que deviner.

### 0.2 Code
- **Simplicité** : HTML/CSS/JS **sans framework**, sans étape de compilation, modules JS natifs (`import` / `export`).
- **Couches** (section 5.3) : l'affichage (`ui/`) ne calcule rien ; la logique (`logique/`) est faite de **fonctions pures** ; seule la couche `api/` appelle Intervals.icu ; seule la couche `cache/` accède à IndexedDB.
- **Imports** : avant de modifier un fichier, vérifier les noms réellement exportés par les modules qu'il importe. Une seule erreur d'import rend toute l'application blanche.
- **Encodage** : fichiers en **UTF-8**. Pas de caractères typographiques spéciaux (tirets longs, guillemets courbes) dans le code et le HTML.
- **API Intervals.icu** : avant d'utiliser un endpoint ou un nom de champ, le **vérifier dans la documentation officielle** (section 5.6). Ne jamais deviner un nom de champ.

### 0.3 Sécurité
- **Clé API** : jamais dans le code, jamais dans git, jamais dans les journaux de la console, jamais dans un export. Elle est saisie par l'utilisateur dans l'écran Réglages et stockée uniquement sur l'appareil.
- **Aucun autre service tiers** que ceux autorisés en ENF-12 (pas de traceur, police externe, CDN, statistiques).
- **Aucun secret dans le dépôt** (destiné à être public) : ni clé, ni jeton, ni mot de passe, même dans les tests, les commentaires ou les exemples. Le `.gitignore` exclut `.env*`, `.claude/settings.local.json`, les dossiers de travail, les sauvegardes, les exports et les fichiers d'activité (`.fit`, `.gpx`, `.tcx`).
- **Données insérées dans le HTML** : toute valeur venant d'Intervals.icu ou de l'adresse (`#/...?param=`) passe par `echapperHtml` (ou `encodeURIComponent` dans une URL, ou une fonction de `logique/format.js` qui renvoie un texte sûr) avant un `innerHTML`. Un paramètre d'adresse est vérifié (format attendu) avant usage. Jamais d'`eval`, de `new Function`, de `setTimeout` avec une chaîne ni d'attribut `on...`.
- **Liens externes** : `https` uniquement, jamais construits à partir des données ; `rel="noopener noreferrer"` pour un nouvel onglet.
- **CSP stricte** dans `index.html` : pas de `'unsafe-inline'` ni de `'unsafe-eval'`, `connect-src` et `img-src` limités aux domaines d'ENF-12, tout le reste en `'self'`. Une balise meta ne peut pas porter `frame-ancestors` (GitHub Pages ne permet pas d'en-têtes) : l'appli refuse elle-même de s'ouvrir dans une iframe.
- **Tests** : données inventées uniquement (pas de vraies activités, noms, lieux ni traces GPS) ; réponses d'Intervals.icu simulées.
- **Actions destructrices** : toute suppression ou tout remplacement de séances dans Intervals.icu demande une confirmation ; une suppression groupée ne vise que les séances créées par l'appli (étiquette `external_id`).
- Ces règles sont vérifiées automatiquement par `tests/securite.test.js` et à chaque recette.

### 0.4 Fin de chaque tâche
1. Incrémenter `VERSION` dans `sw.js` et `VERSION_APP` côté JS.
2. Lancer `node --test` : tout doit passer.
3. Vérifier qu'il n'y a aucune erreur d'import.
4. Faire un commit git avec un message en français qui cite les identifiants (F-xx, C-xx).
5. Résumer en quelques lignes : ce qui est fait, ce que je dois tester moi-même.

### 0.5 Environnement de développement
- Poste Windows, dossier : `C:\Users\quent\Desktop\Code\appli_triathlon`
- **Ne jamais ouvrir `index.html` en double-cliquant** (`file://` bloque les modules JS : page blanche).
- Serveur local, lancé **depuis le dossier du projet** et limité au PC :
  ```powershell
  python -m http.server 8000 --bind 127.0.0.1
  ```
  puis ouvrir **http://localhost:8000**.
- Pendant le développement : F12, **Application, Service workers**, cocher « Update on reload », puis recharger avec **Ctrl+F5**.
- En cas de page blanche : F12, **Console**, lire l'erreur rouge (fichier + ligne).
- Tests automatiques : `node --test`

---

## 1. Objectif du projet

### 1.1 Contexte
Je prépare des triathlons en alternance, avec un emploi du temps variable et peu de temps d'entraînement. J'utilise une **montre Suunto 9 Baro**. Mes activités sont synchronisées vers **Intervals.icu**, qui calcule ma charge et ma forme.

### 1.2 Problème
- L'appli Suunto affiche bien mes activités mais ne permet pas de **planifier** sérieusement.
- Intervals.icu est très complet mais son site est **dense et peu pratique sur téléphone**.
- Je veux **une seule appli mobile, claire et agréable**, pour tout voir et tout programmer.

### 1.3 Objectif général
> **Créer une application mobile soignée, inspirée de l'appli Suunto, qui utilise Intervals.icu comme source de données pour suivre, analyser et programmer mes entraînements de triathlon.**

### 1.4 Objectifs spécifiques

| N° | Objectif | Résultat attendu |
|---|---|---|
| O1 | **Voir** | En ouvrant l'appli, je vois ma dernière activité, ma séance du jour et ma forme |
| O2 | **Suivre** | Je parcours mes activités réalisées et leurs détails |
| O3 | **Planifier** | Je programme une séance structurée en moins d'une minute, et elle arrive sur ma montre |
| O4 | **Comprendre** | Je vois ma charge, ma forme et l'écart entre le prévu et le réalisé |

### 1.5 La boucle complète
```mermaid
flowchart LR
    A["Appli : je programme une seance"] --> B["Intervals.icu : calendrier"]
    B -->|"SuuntoPlus Guides"| C["Montre Suunto 9 Baro"]
    C --> D["Je fais la seance"]
    D -->|"Synchronisation Suunto"| B
    B --> E["Appli : activite, charge, forme"]
```

### 1.6 Utilisateur cible
**D'abord moi, puis toute personne qui a un compte Intervals.icu** (D-63) : course, vélo, natation, triathlon, musculation, seuls ou combinés ; chacun installe l'appli et se connecte avec son propre compte. Multi-utilisateur et mode coach : hors périmètre. Exception (D-52, lot LCO) : mon père utilise l'appli avec son propre compte Intervals.icu et me désigne comme coach ; j'ai un écran Coach pour lui programmer des séances, il a un écran Entraîneur pour les voir. Chaque appareil garde une seule clé, celle de son propriétaire.

### 1.7 Périmètre

| Inclus | Exclu |
|---|---|
| Natation, vélo, course, enchaînements, renforcement, repos | Nutrition |
| Lecture des activités, de la forme et du profil depuis Intervals.icu | Suivi médical et diagnostic |
| Création, modification et suppression de séances prévues dans Intervals.icu | Réseau social, abonnés, classements, likes |
| Ressenti et bien-être enregistrés dans Intervals.icu | Paiement et abonnement |
| Cartes de parcours (dernier lot) | ~~Calculs d'analyse refaits dans l'appli~~ : inclus à partir des lots LC (D-41) |

### 1.8 Prérequis (à faire par moi, hors code)
- Compte Intervals.icu avec **Suunto connecté directement** (pas seulement via Strava : les données venant de Strava ne sont pas transmises par l'API d'Intervals.icu).
- Dans les réglages Intervals.icu : case **« Upload planned workouts »** cochée pour Suunto.
- Vérifier dans l'appli Suunto que la 9 Baro accepte les **SuuntoPlus Guides**.
- Récupérer l'**identifiant athlète** et la **clé API** dans les réglages d'Intervals.icu (section « Developer Settings »).

### 1.9 Contraintes
- **Budget** : 0 €.
- **Développement** : Claude Code, lot par lot ; je teste et valide chaque lot.
- **Compétences** : principalement Python ; le JS est commenté en français.

---

## 2. Périmètre fonctionnel

**Légende** : Prio M = indispensable, S = important, C = bonus. Lot : découpage de la section 6. Chaque fonction appartient à un seul lot.

### A. Socle et connexion

| ID | Fonction | Prio | Lot |
|---|---|---|---|
| F-01 | Écran Réglages : saisir l'identifiant athlète et la clé API, bouton « Tester la connexion » | M | L0 |
| F-02 | Afficher le nom de l'athlète renvoyé par Intervals.icu (preuve que la connexion marche) | M | L0 |
| F-03 | Effacer les identifiants et tout le cache (« Se déconnecter ») | M | L0 |
| F-04 | Premier lancement sans identifiants : écran d'accueil qui explique où trouver la clé et renvoie vers Réglages | M | L0 |

### B. Activités réalisées

| ID | Fonction | Prio | Lot |
|---|---|---|---|
| F-10 | Fil des activités, de la plus récente à la plus ancienne, chargement progressif en descendant | M | L1 |
| F-11 | Carte d'activité : icône et couleur du sport, titre, date et heure, distance, durée, vitesse ou allure selon le sport, charge | M | L1 |
| F-12 | Filtre par sport | S | L1 |
| F-13 | Détail d'une activité : résumé, FC moyenne et max, puissance moyenne si présente, dénivelé, charge, zones de temps si présentes, tours ou intervalles si présents | M | L1 |
| F-14 | Tirer vers le bas pour rafraîchir | S | L1 |

### C. Tableau de bord

| ID | Fonction | Prio | Lot |
|---|---|---|---|
| F-20 | Carte « Séance du jour » (prévue), ou « Repos » si rien n'est prévu | M | L2 |
| F-21 | Carte « Dernière activité » qui ouvre son détail | M | L2 |
| F-22 | Widget « Durée ce mois-ci » avec comparaison au mois précédent et petite courbe cumulée | M | L2 |
| F-23 | Widget « Forme » : CTL, ATL, TSB du jour avec une phrase simple (ex. « Frais », « Fatigue élevée ») | M | L2 |
| F-24 | Widget mini-calendrier du mois (un point coloré par jour d'activité) qui ouvre l'Agenda | S | L2 |
| F-25 | Widget « Semaine en cours » : volume prévu et réalisé par sport | S | L2 |
| F-26 | Historique de la forme (CTL, ATL, TSB sur 6 semaines, 3 mois ou 1 an), ouvert uniquement depuis le widget « Forme » (ajouté le 26/11/2026, D-26) | S | L2 |

### D. Agenda

| ID | Fonction | Prio | Lot |
|---|---|---|---|
| F-30 | Vue mois : un point par activité, couleur du sport ; jour du jour mis en évidence | M | L3 |
| F-31 | Vue semaine : séances prévues et activités réalisées, jour par jour | M | L3 |
| F-32 | Distinguer visuellement prévu (contour) et réalisé (plein) ; une activité faite remplace la séance prévue correspondante (D-82) | M | L3 |
| F-33 | Totaux de la période affichée : durée, distance, dénivelé, nombre d'activités ; puis les kilomètres de chaque sport pratiqué, ou sa durée s'il n'a pas de distance (D-66, D-67) ; pour une période à venir, le même récap sur les séances prévues (D-79) | M | L3 |
| F-34 | Toucher un jour : liste de ses séances prévues et activités | M | L3 |
| F-35 | Vue « 30 jours » glissants | C | L3 |

### E. Programmation

| ID | Fonction | Prio | Lot |
|---|---|---|---|
| F-40 | Créer une séance prévue : date, sport, titre, durée ou distance, description | M | L4 |
| F-41 | Construire une séance structurée par blocs : échauffement, répétitions (n x durée ou distance à une zone, avec récupération), retour au calme | M | L4 |
| F-42 | Convertir les blocs en texte de séance au format Intervals.icu (fonction pure testée), pour que la séance parte structurée sur la montre | M | L4 |
| F-43 | Modifier et supprimer une séance prévue | M | L4 |
| F-44 | Déplacer une séance vers une autre date (« Déplacer vers… ») | S | L4 |
| F-45 | Créer une séance à partir d'une séance existante (dupliquer) | S | L4 |
| F-46 | Séance « Repos » (note dans le calendrier, sans structure) | S | L4 |
| F-47 | Bibliothèque de séances types : utiliser les séances de la bibliothèque Intervals.icu | C | L4 |

### F. Profil

| ID | Fonction | Prio | Lot |
|---|---|---|---|
| F-50 | En-tête : nom, montre (Suunto 9 Baro, texte réglable) | M | L5 |
| F-51 | Totaux depuis le début de l'année : activités, distance, durée, jours actifs | M | L5 |
| F-52 | Totaux par sport avec barre de proportion (comme l'appli Suunto) | M | L5 |
| F-53 | Seuils par sport lus dans Intervals.icu : FTP, FC seuil, allure seuil, CSS | M | L5 |
| F-54 | Zones par sport lues dans Intervals.icu | S | L5 |

### G. Ressenti et bien-être

| ID | Fonction | Prio | Lot |
|---|---|---|---|
| F-60 | Sur le détail d'une activité : saisir le RPE (1 à 10) et le ressenti, enregistrés dans Intervals.icu | M | L6 |
| F-61 | Commentaire sur une activité, enregistré dans Intervals.icu | S | L6 |
| F-62 | Bilan du jour : fatigue, qualité du sommeil, douleurs, poids en option, enregistré dans les données « wellness » d'Intervals.icu | M | L6 |
| F-63 | Rappel discret sur le tableau de bord si une activité du jour n'a pas de RPE | S | L6 |

### H. Cartes de parcours

| ID | Fonction | Prio | Lot |
|---|---|---|---|
| F-70 | Carte du parcours sur le détail d'une activité GPS (tracé depuis les données de position d'Intervals.icu) | S | L7 |
| F-71 | Aperçu de carte sur la carte d'activité du fil | C | L7 |

### I. Objectif et plan d'entraînement (ajouté le 23/11/2026, D-18)

| ID | Fonction | Prio | Lot |
|---|---|---|---|
| F-80 | Objectif : course A (nom, date, sport) enregistrée dans Intervals.icu, affichée dans l'agenda et sur l'accueil (compte à rebours) | M | L8 |
| F-81 | Semaine type : séances du lundi au dimanche, éditées avec l'éditeur de séances, rangées dans un dossier de la bibliothèque Intervals.icu | M | L8 |
| F-82 | Réglages de progression, choisis à la main dans chaque bloc (D-59) : semaines de travail, semaines de coupure et leur volume (%), temps par sport et par semaine avec le total ; communs au plan : affûtage, plafond en heures (avertissement) | M | L8 |
| F-83 | Calcul du plan par blocs à partir des temps choisis (D-59 ; hausse automatique seulement pour un bloc d'avant D-59 pas encore réglé) ; séances adaptées au temps voulu, au choix : plus d'endurance (répétitions inchangées, par défaut) ou plus de tout ; zones inchangées | M | L8 |
| F-84 | Aperçu du plan semaine par semaine avant envoi ; vue du plan entier (temps par sport de chaque semaine) et vue par bloc (D-59) | M | L8 |
| F-85 | Envoi groupé des séances du plan dans le calendrier, avec une étiquette propre au plan | M | L8 |
| F-86 | Régénération des semaines à venir après une modification, sans toucher aux séances manuelles | S | L8 |
| F-87 | Suppression des séances à venir du plan | S | L8 |
| F-88 | Bibliothèque « Mes séances » et blocs à contenu propre : chaque bloc a un nom, une durée et sa grille de la semaine ; une séance peut être placée dans plusieurs blocs ; le volume continue de monter de bloc en bloc ; migration de l'ancienne semaine type sans changer le plan en cours (ajouté le 24/11/2026, D-22) | M | L8 |
| F-89 | Objectifs de course par discipline et transitions (temps ou allure, T1, T2), temps total visé affiché sur l'écran Objectif et l'accueil (ajouté le 24/11/2026, D-22) | S | L8 |
| F-134 | Importer un plan préparé avec Claude : l'appli donne la consigne à copier, je colle la réponse (ou je choisis un fichier), je vois l'aperçu, puis l'appli crée les séances, les blocs et l'objectif ; renforcement avec exercices compris (ajouté le 22/12/2026) | M | L8 |
| F-135 | Import d'un plan : les séances évitent les créneaux occupés de Mes disponibilités, semaine par semaine (même jour au plus près de l'heure prévue, sinon un jour voisin) ; la consigne donnée à Claude contient les heures occupées, sans les noms (ajouté le 27/12/2026) | M | L8 |
| F-136 | Répartition des semaines : chaque semaine du plan avec ses séances et ses créneaux occupés ; changer le jour ou l'heure d'une séance, ou la retirer, pour une semaine ou pour tout le bloc ; avant l'import, puis à tout moment depuis l'aperçu du plan (ajouté le 27/12/2026) | M | L8 |
| F-137 | Séance structurée avec consignes : texte libre gardé en plus des étapes ou des exercices (watts, allure, matériel, nutrition), affiché sur l'accueil et l'agenda, modifiable dans l'éditeur ; import d'un plan daté complet, une semaine par bloc (ajouté le 27/12/2026) | M | L8 |
| F-176 | Cible concrète à côté de chaque zone, selon le sport : min/km en course, min/100 m en natation, watts à vélo, bpm en plus quand le bloc se suit à la FC ; cadence à vélo saisie ou lue dans la description et envoyée à la montre ; affichée en haut de la séance quand je l'ouvre, dans l'éditeur, et dans les étapes dépliées de l'accueil et de l'agenda (ajouté le 31/12/2026) | M | L8 |
| F-169 | Course à pied en min/km : allure exacte d'une étape (décrite, saisie ou importée) envoyée à la montre, et allures de chaque zone affichées selon mon allure seuil (ajouté le 28/12/2026) | M | L8 |
| F-168 | Séance décrite en toutes lettres (« 15 min échauffement, 5 x 3 min à 250 W, récup 2 min ») : l'appli en tire le plan structuré, le montre pendant la saisie avec ce qu'elle a supposé, et l'enregistre avec la séance ; de même pour une séance déjà enregistrée en texte et pour un plan importé sans étapes (ajouté le 28/12/2026) | M | L8 |

### J. Analyse d'une activité (ajouté le 26/11/2026, D-31)

Détail d'une activité (E-03) organisé en onglets sur mobile : Résumé · Graphiques · Zones · Intervalles · Courbe. Numéros F-100 et suivants : F-80 à F-89 sont déjà pris par L8.

| ID | Fonction | Prio | Lot |
|---|---|---|---|
| F-100 | Résumé : sport, date et heure, nom, distance, durée, vitesse ou allure moyenne, dénivelé, charge, intensité, RPE et sensation ; puis, seulement si les données existent : puissance normalisée et moyenne, variabilité, FC moyenne et max, cadence, travail (kJ), calories. Une donnée absente ne s'affiche pas | M | LA |
| F-101 | Graphiques : chronologie empilée sur un même axe (temps ou distance, au choix) : puissance, FC, cadence, vitesse ou allure, altitude, selon les flux disponibles ; intervalles en bandes ; curseur commun qui lit toutes les valeurs au même instant ; plein écran en paysage | M | LA |
| F-102 | Intervalles : tableau des intervalles d'Intervals.icu (durée, puissance moyenne, FC moyenne et max, cadence, allure, pente, intensité, zone), filtre Travail / Tout / Récupération, ligne de moyenne ; toucher un intervalle le met en évidence sur la chronologie | M | LA |
| F-103 | Zones : temps et pourcentage par zone (puissance pour le vélo, FC pour tous, allure pour course et natation), bornes et noms des zones d'Intervals.icu | M | LA |
| F-104 | Histogramme : répartition du temps par tranche de puissance (vélo) ou d'allure (course, natation) | S | LA |
| F-105 | Courbe : courbe de puissance (ou d'allure) de l'activité comparée au record « all time » (D-61), et tableau des meilleurs efforts (5 s, 1 min, 5 min, 20 min ; 400 m, 1 km, 5 km ; 100 m, 400 m), en valeur absolue et en W/kg quand c'est pertinent | M | LA |
| F-106 | Activités sur le même parcours (`route_id` d'Intervals.icu), si elles existent | C | LA |

### K. Performances (ajouté le 26/11/2026, D-31)

Écran E-12 « Performances », ouvert depuis le Profil : un onglet par sport (Vélo · Course · Natation), records de tous les temps (D-35 : plus de choix de période ni de comparaison).

| ID | Fonction | Prio | Lot |
|---|---|---|---|
| F-110 | Vélo : courbe de puissance de 1 s à plus de 2 h, en W ou en W/kg | M | LP |
| F-111 | Course : courbe d'allure (meilleurs temps du 400 m au semi-marathon), et courbe de puissance si les données existent | M | LP |
| F-112 | Natation : courbe d'allure (100 m, 200 m, 400 m, 1 500 m) | M | LP |
| F-113 | ~~FC : courbe de FC maximale tenue selon la durée, pour chaque sport~~ : abandonné le 29/12/2026 à ma demande (D-84) | S | LP |
| F-114 | Tableau des meilleurs efforts par durée ou distance, avec la date et un lien vers l'activité | M | LP |
| F-115 | Évolution de l'eFTP dans le temps (l'API ne donne pas d'historique de l'allure seuil ni de la CSS) | C | LP |
| F-116 | ~~Widget « Records récents » sur le tableau de bord~~ : abandonné le 27/11/2026 à ma demande (D-39) | C | LP |

### L. Calculs faits par l'appli (ajouté le 27/11/2026, D-41)

But : le jour où Intervals.icu serait remplacé, seule la récupération des séances et l'envoi sur la montre seraient à refaire.
Intervals.icu garde les données brutes (séances, flux), tes réglages (seuils, zones, matériel, matériel de chaque séance) et parle à la
montre ; l'appli fait les calculs. Chaque séance garde les seuils de son époque (`icu_ftp`, `lthr`, `threshold_pace` de l'activité).

| ID | Fonction | Prio | Lot |
|---|---|---|---|
| F-120 | Charge de chaque séance calculée par l'appli (fonction pure testée) : puissance (vélo, course avec capteur), allure (course), vitesse par rapport à la CSS (natation), FC seule, RPE à défaut ; avec les seuils de la séance | M | LC1 |
| F-121 | Forme (CTL 42 j, ATL 7 j, TSB) calculée à partir de ces charges ; widget Forme (F-23) et historique (F-26) basés dessus | M | LC1 |
| F-122 | Calcul au fil de l'eau : détail d'une séance téléchargé une fois, résultat léger gardé (charge, seuils utilisés), recalcul si les seuils changent ; premier calcul des derniers mois avec une barre de progression | M | LC1 |
| F-123 | Contrôle pendant la transition : écran qui compare charge et forme de l'appli à celles d'Intervals.icu, avant de basculer | S | LC1 |
| F-124 | Modifier ses seuils et ses zones dans l'appli (Profil), enregistrés dans Intervals.icu | S | LC1 |
| F-132 | Importer une séance depuis un fichier (.zwo de Zwift, .mrc, .erg, .fit) téléchargé ailleurs, convertie par Intervals.icu et rangée dans Mes séances (ajouté le 27/11/2026, D-51) ; plusieurs fichiers ou une archive .zip à la fois, rangés par sport (D-55) | S | L8 |
| F-131 | Bilan de la semaine, chaque lundi sur l'accueil : volume réalisé et prévu par sport, charge de la semaine comparée aux 4 précédentes, une phrase simple ; se ferme une fois lu | S | LC1 |
| F-125 | Écran Matériel (depuis le Profil) : vélos, chaussures et leurs pièces (chaîne, pneus, plaquettes, cassette, cales...), rangés dans Intervals.icu | M | LC2 |
| F-126 | Kilomètres et usure calculés par l'appli (somme des séances de chaque matériel), limite d'usure par pièce, bouton « Remplacé » qui remet le compteur à zéro | M | LC2 |
| F-127 | Choisir le matériel d'une séance (détail d'une activité) | S | LC2 |
| F-128 | Alerte discrète sur l'accueil quand une pièce atteint sa limite d'usure | S | LC2 |
| F-133 | Pièce partagée entre plusieurs vélos (ex. chaîne utilisée dehors et sur home trainer) : cases « Sert sur », compteur qui additionne les sorties de ces vélos, une seule alerte (ajouté le 21/12/2026) | S | LC2 |
| F-129 | Zones, histogrammes, meilleurs efforts et courbe d'une séance calculés par l'appli à partir des flux (remplacent les endpoints d'analyse de LA) | S | LC3 |
| F-130 | Records et courbes de l'écran Performances agrégés par l'appli à partir des résultats de chaque séance (12 derniers mois), réunis aux records plus anciens d'Intervals.icu (D-57) | S | LC3 |

### M. Coach (ajouté le 01/12/2026, D-52)

But : programmer les séances de mon père, qui me désigne comme coach dans Intervals.icu, en surveillant sa charge pour ne pas le surcharger ; lui voit les séances que je lui prépare et sa progression avec les mêmes écrans que moi.
Prérequis côté athlète (hors code) : compte Intervals.icu, coach désigné (moi), accès API autorisé aux coachs (réglage `follower_api_access` = COACHES), montre connectée avec l'envoi des séances prévues.

| ID | Fonction | Prio | Lot |
|---|---|---|---|
| F-140 | Liste des athlètes que je coache, lue dans Intervals.icu (`GET /athletes`, moi exclu) ; seuls l'identifiant et le nom sont gardés | M | LCO |
| F-141 | Écran Coach (depuis le Profil, carte affichée si j'ai au moins un athlète) : forme de l'athlète (TSB et sa phrase, CTL, ATL, courbes sur 6 semaines) | M | LCO |
| F-142 | Charge par semaine : 4 semaines réalisées, semaine en cours (réalisé + prévu) et semaine suivante (prévu), charge prévue lue sur les séances (`icu_training_load`) | M | LCO |
| F-143 | Alertes de surcharge : TSB < -30, ou semaine (réalisé + prévu) à plus de 130 % de la moyenne des 4 semaines réalisées précédentes (même seuil que F-131) | M | LCO |
| F-144 | Programmer, modifier, déplacer et supprimer une séance dans le calendrier de l'athlète avec l'éditeur E-05 ; séances des 14 prochains jours listées sur l'écran Coach ; séance créée étiquetée `coach-...` (external_id) | M | LCO |
| F-145 | Écran Entraîneur (côté athlète) : séances créées par son coach (`created_by_id` différent de lui, ou étiquette `coach-`), 14 jours passés (faite ou non, par `paired_event_id` des activités) et 14 jours à venir ; carte sur le Profil quand il y en a | M | LCO |
| F-146 | Accueil de l'athlète : prochaine séance de son coach dans les 7 jours | S | LCO |

### N. Disponibilités (ajouté le 21/12/2026, D-58)

But : voir mes heures de travail et de cours à côté de mes séances, pour les caler moi-même.

| ID | Fonction | Prio | Lot |
|---|---|---|---|
| F-150 | Écran Mes disponibilités : horaires de travail répétés (nom, jours de la semaine, de telle heure à telle heure), sur une période facultative ; modifier, supprimer | M | LD |
| F-151 | Importer un calendrier .ics (Nantes Université, Google Agenda ; archive .zip acceptée), lu sur l'appareil ; mettre à jour avec un nouveau fichier, supprimer | M | LD |
| F-152 | Agenda, vue semaine : grille de 5 h à 23 h avec créneaux occupés, séances prévues et réalisées ; toucher une heure programme une séance à cette heure ; message quand une séance chevauche un créneau occupé | M | LD |
| F-153 | Éditeur de séance : créneaux libres du jour choisi (un appui remplit l'heure) et avertissement de chevauchement ; l'appli ne place rien toute seule | S | LD |
| F-154 | Suivre un calendrier par son lien (Nantes Université, Google Agenda) : rechargé tout seul après 6 h à l'ouverture de la semaine, ou à la demande ; passe par le relais | S | LD |
| F-155 | Emploi du temps visible pendant les réglages : derrière la semaine type d'un bloc (une semaine réelle du bloc au choix), alertes des séances du plan sur un créneau occupé (toutes les semaines à venir du bloc, et pendant qu'on glisse une séance) ; bande de la journée dans l'éditeur de séance | M | LD |
| F-156 | Horaire répété toutes les semaines sur plusieurs périodes d'un coup, dates saisies l'une sous l'autre (semaines à cocher remplacées par le calendrier de F-158) | M | LD |
| F-157 | Importer un emploi du temps depuis des captures d'écran : consigne à copier dans Claude avec les captures, réponse collée, aperçu où l'on décoche ce qui est faux, puis créneaux ajoutés aux disponibilités | M | LD |
| F-158 | Indisponibilité choisie au doigt : dates touchées ou glissées sur un calendrier (semaine entière ou colonne en un appui), ou toutes les semaines ; heures peintes sur une grille, « Tous les jours pareil » ou « Selon le jour » ; heures exactes réglables au clavier | M | LD |
| F-159 | Agenda : glisser à gauche ou à droite avec le doigt pour passer à la semaine suivante ou précédente (de même pour le mois et les 30 jours) ; la page reste à la même hauteur | S | LD |
| F-166 | Mes disponibilités : bouton « Copier mes disponibilités », en texte sur 26 semaines (horaires, calendriers et créneaux occupés semaine par semaine), à coller dans une conversation pour caler un plan ; aucune adresse de calendrier | M | LD |
| F-167 | Agenda : garder le doigt appuyé sur une séance prévue pour la glisser vers un autre jour, une autre heure (quart d'heure), « Sans heure » ou la semaine d'à côté ; en vue mois, glisser un jour vers un autre ; bouton Annuler | M | LD |

### O. Tous les sports (ajouté le 22/12/2026, D-63)

But : que l'appli serve aussi à quelqu'un qui ne fait pas de triathlon, par exemple course et renforcement, ou vélo seul.

| ID | Fonction | Prio | Lot |
|---|---|---|---|
| F-160 | Séance de renfo par blocs d'exercices : nom, séries, répétitions ou durée, charge, repos, « de chaque côté » ; bloc fait en plusieurs tours (circuit) ; enregistrée en texte lisible dans Intervals.icu | M | LG |
| F-161 | Liste des exercices affichée sur la séance, l'accueil, l'agenda et l'aperçu du plan ; durée estimée | M | LG |
| F-162 | Renfo dans un plan : semaines plus chargées ou plus légères par le nombre de séries (ou de tours) ; répétitions, charge et repos inchangés | S | LG |
| F-163 | Mes sports (Réglages) : sports pratiqués, mis en avant dans l'éditeur, le plan, l'objectif et les performances ; tous par défaut | M | LG |
| F-164 | Programme sans course : l'objectif est une date de fin, sans affûtage ni semaine de course | M | LG |
| F-165 | Noter une séance déjà faite (renfo avec exercices, ou autre sport avec durée et distance) : date, durée réelle, RPE, commentaire ; bouton « Je l'ai faite » sur une séance prévue, dont on ajuste le contenu ; modification (D-77) et suppression d'une séance ajoutée ainsi | M | LG |

### P. Seuils SV1 et SV2 (ajouté le 29/12/2026, D-83)

But : passer de l'historique des séances à un modèle personnel de l'endurance, qui s'affine avec les nouvelles séances. Les seuils sont toujours présentés comme des estimations indirectes, avec une marge et une confiance : la FC et les performances ne mesurent pas les seuils ventilatoires.

| ID | Fonction | Prio | Lot |
|---|---|---|---|
| F-170 | Lecture des séances des 12 derniers mois (natation, vélo, course) : FC, allure ou puissance nettoyées (pics, capteur figé, FC calée sur la cadence), résumé léger gardé par séance | M | LS |
| F-171 | Passages stables de 3 min, relation entre FC et allure ou puissance, dérive cardiaque des longues sorties | M | LS |
| F-172 | Estimation de SV1 et SV2 par sport en croisant plusieurs indices, avec marge, confiance et détail des indices ; tests de terrain proposés quand un indice manque | M | LS |
| F-173 | Trois zones (sous SV1, entre les deux, au-dessus de SV2) divisées en cinq, en bpm et en min/km, min/100 m ou W | M | LS |
| F-174 | Temps dans les trois zones, forme de la répartition (polarisée, pyramidale...) sur 4 semaines et par semaine, par sport et tous sports réunis | M | LS |
| F-175 | Progression : évolution des trois zones dans le temps (SV1 et SV2 avec leur marge), sur 12 mois ou depuis la première séance (D-85) ; allure ou puissance tenue à FC égale par mois | S | LS |

---

## 3. Exigences non fonctionnelles

### A. Plateforme
| ID | Exigence | Critère de vérification |
|---|---|---|
| ENF-01 | PWA installable sur l'écran d'accueil | Installation OK sur iPhone (Safari) et Android (Chrome), une fois en ligne en HTTPS |
| ENF-02 | Mobile d'abord, utilisable sur PC | Affichage correct de 360 à 1920 px, sans défilement horizontal |
| ENF-03 | Navigateurs récents | 2 dernières versions de Safari, Chrome, Edge, Firefox |
| ENF-04 | Hébergement statique gratuit en HTTPS | GitHub Pages, quand je déciderai de mettre en ligne |

### B. Données et hors ligne
| ID | Exigence | Critère de vérification |
|---|---|---|
| ENF-05 | Intervals.icu est la seule source de vérité | Aucune donnée d'entraînement n'existe uniquement dans l'appli |
| ENF-06 | Consultation hors ligne | En mode avion : les dernières données chargées restent consultables, avec la mention « Hors ligne, données du jj/mm à hh:mm » |
| ENF-07 | Écriture en ligne seulement | Sans réseau, les boutons de création et modification sont désactivés avec un message clair ; rien n'est perdu en silence |
| ENF-08 | Cache jetable | Vider le cache ne fait perdre aucune donnée (tout est rechargé depuis Intervals.icu) |

### C. Performance et API
| ID | Exigence | Critère de vérification |
|---|---|---|
| ENF-09 | Ouverture rapide | Tableau de bord affiché depuis le cache en < 1 s, puis mis à jour |
| ENF-10 | Réaction immédiate | Retour visuel < 0,3 s après chaque action |
| ENF-11 | Appels API sobres | Données chargées par plages de dates, champs limités au besoin, pas de rechargement si les données en cache ont moins de 5 min (sauf rafraîchissement manuel) |

### D. Sécurité et confidentialité
| ID | Exigence | Critère de vérification |
|---|---|---|
| ENF-12 | Services externes autorisés : **intervals.icu** uniquement, plus le fournisseur de tuiles de carte à partir de L7 et mon relais de calendriers (F-154, son adresse exacte) | CSP `connect-src` limitée à ces domaines ; aucune autre requête dans l'onglet Réseau |
| ENF-13 | Clé API protégée | Stockée sur l'appareil uniquement, masquée à l'écran, absente du code, de git, de la console et des exports |
| ENF-14 | Déconnexion complète | « Se déconnecter » efface identifiants et cache |

### E. Ergonomie et design
| ID | Exigence | Critère de vérification |
|---|---|---|
| ENF-15 | Design « E », décrit dans `docs/design.md` (D-20) | Fond noir type écran de montre, police Archivo très grasse pour les chiffres, cartes discrètes, couleur réservée aux sports, barre de navigation flottante en bas |
| ENF-16 | Mode clair disponible | Suit le réglage du téléphone, choix manuel dans Réglages |
| ENF-17 | Utilisable d'une main | Zones cliquables ≥ 44 x 44 px ; actions principales en bas |
| ENF-18 | Une couleur et une icône par sport | Voir 9.3 |
| ENF-19 | Accessibilité | Contraste ≥ 4,5:1 ; une icône accompagne chaque couleur |
| ENF-20 | Langue et formats | Français, jj/mm/aaaa, unités métriques, semaine du lundi au dimanche |
| ENF-21 | Police Archivo copiée en local (`fonts/`, licence OFL) autorisée, polices système en secours | Aucune police téléchargée depuis Internet (CSP `font-src 'self'`) |
| ENF-22 | États clairs | Chaque écran gère : chargement (squelette), vide, erreur réseau, erreur d'identifiants |

### F. Maintenabilité
| ID | Exigence | Critère de vérification |
|---|---|---|
| ENF-23 | Code simple et lisible | Sans framework ; couches séparées ; commentaires en français |
| ENF-24 | Logique testée | Conversions, formatage, calculs de totaux et génération du texte de séance couverts par `node --test` |
| ENF-25 | API isolée | Tous les appels Intervals.icu passent par `api/` ; les données reçues sont converties en objets internes (9.2) avant d'aller vers l'affichage |
| ENF-26 | Bibliothèques et ressources autorisées | Leaflet (cartes, L7), copiée en local dans `lib/` ; police Archivo (D-20), copiée en local dans `fonts/`. Aucune autre sans décision au journal |

---

## 4. Données

### 4.1 Principe
- **Intervals.icu stocke tout** : activités, séances prévues, profil, seuils, forme, ressenti, bien-être.
- **L'appli stocke seulement** : les identifiants, les réglages d'affichage et un **cache** des dernières réponses.
- Les données d'Intervals.icu sont converties en **objets internes simples** (9.2) par la couche `api/`. L'affichage ne manipule jamais directement les réponses brutes de l'API.

### 4.2 Stockage local (IndexedDB `triathlon-app`)
| Store | Contenu |
|---|---|
| `reglages` | identifiant athlète, clé API, thème, nom de la montre ; disponibilités (clé `disponibilites` : horaires et calendriers importés, F-150, F-151) |
| `cache` | réponses converties, avec la date de chargement et la plage de dates couverte |
| `meta` | `schema_version` du cache |

Un changement de format du cache incrémente `schema_version` et **vide simplement le cache** (pas de migration : tout se recharge).

### 4.3 Unités internes
Durée en s, distance en m, puissance en W, FC en bpm, dates locales `AAAA-MM-JJ`. Conversion pour l'affichage dans `logique/format.js`.

---

## 5. Architecture

### 5.1 Vue d'ensemble
```mermaid
flowchart LR
    UI["Affichage - ui"] --> LOG["Logique - fonctions pures"]
    UI --> API["Acces Intervals.icu - api"]
    API --> CACHE["Cache - IndexedDB"]
    API -->|"HTTPS + cle API"| ICU["Intervals.icu"]
    SW["Service worker"] --> UI
```

### 5.2 Arborescence
```text
appli_triathlon/
├── CLAUDE.md
├── index.html              # Point d'entrée unique (<main id="app">) + barre de navigation
├── manifest.json
├── sw.js                   # Service worker (cache des fichiers), VERSION
├── package.json            # Uniquement pour node --test
├── css/style.css           # Design E : thèmes sombre et clair, couleurs par sport, composants (docs/design.md)
├── fonts/                  # Police Archivo en woff2 + licence OFL (D-20)
├── icons/
├── js/
│   ├── app.js              # Démarrage + routeur par ancre
│   ├── api/
│   │   ├── client.js       # Requêtes HTTPS, authentification, erreurs
│   │   ├── activites.js    # Lecture des activités
│   │   ├── evenements.js   # Séances prévues (lecture, création, modification, suppression)
│   │   ├── athlete.js      # Profil, seuils, zones
│   │   └── wellness.js     # Forme, bien-être
│   ├── cache/
│   │   └── stockage.js     # IndexedDB (seule couche qui y accède)
│   ├── logique/
│   │   ├── format.js       # Durées, distances, allures, dates
│   │   ├── sports.js       # Correspondance types Intervals.icu -> sports de l'appli
│   │   ├── totaux.js       # Totaux par période et par sport
│   │   ├── forme.js        # Phrase de forme selon TSB
│   │   └── seance.js       # Blocs -> texte de séance Intervals.icu
│   └── ui/                 # Un fichier par écran + composants.js
├── lib/                    # Leaflet (L7)
└── tests/
```
L'assistant peut ajuster cette arborescence si c'est plus clair, en le notant au journal.

### 5.3 Couches
| Couche | Rôle | Règle |
|---|---|---|
| `ui/` | Écrans, composants, navigation | Aucun calcul, aucun appel réseau direct |
| `logique/` | Conversions, totaux, texte de séance | Fonctions pures, testées |
| `api/` | Appels Intervals.icu, conversion en objets internes, lecture et écriture du cache | Seule couche qui appelle le réseau |
| `cache/` | IndexedDB | Seule couche qui accède à IndexedDB |

### 5.4 Authentification
- En-tête HTTP `Authorization: Basic` + base64 de `API_KEY:<clé>`.
- L'identifiant athlète `0` désigne l'athlète propriétaire de la clé ; l'identifiant saisi sert de repli.
- Erreur 401 ou 403 : message « Identifiants refusés » + lien vers Réglages.

### 5.5 Stratégie de chargement
1. Afficher immédiatement le cache s'il existe.
2. En parallèle, appeler l'API si le cache a plus de 5 min ou si l'utilisateur rafraîchit.
3. Remplacer l'affichage par les données fraîches, sans saut visuel.
4. Erreur réseau : garder le cache affiché avec la mention hors ligne (ENF-06).

### 5.6 Références Intervals.icu (à vérifier avant chaque usage)
- Présentation de l'API : https://www.intervals.icu/features/open-api/
- Documentation des endpoints : https://intervals.icu/api-docs.html
- Interface Swagger : https://intervals.icu/api/v1/docs/swagger-ui/index.html
- Forum, fil « API access to Intervals.icu » : https://forum.intervals.icu/t/api-access-to-intervals-icu/609
- Envoi des séances sur Suunto : https://forum.intervals.icu/t/upload-workouts-to-suunto-watches/9560

Familles d'endpoints utilisées (noms exacts à confirmer dans la documentation) : athlète (profil, réglages par sport), activités (liste par dates, détail, intervalles, données de position), événements (séances prévues), wellness (forme CTL/ATL, bien-être).

### 5.7 Risques techniques
| Risque | Impact | Parade |
|---|---|---|
| L'API refuse les appels depuis le navigateur (CORS) | Appli impossible sans serveur | **Vérifié dès L0.** Plan B : petit relais gratuit (ex. Cloudflare Worker) noté au journal avant tout développement |
| Limites d'appels de l'API | Erreurs 429 | Cache, plages de dates, pas de rechargement inutile (ENF-11) |
| Nom de champ ou endpoint mal deviné | Données absentes ou fausses | Vérification systématique dans la documentation (0.2) ; conversion centralisée dans `api/` |
| Activités venant de Strava | Invisibles dans l'appli | Prérequis 1.8 : Suunto connecté directement |
| Texte de séance mal interprété | Séance mal envoyée sur la montre | Tests unitaires de `seance.js` + test réel sur la montre en recette L4 |
| Ancienne version bloquée dans le cache | Corrections non reçues | `VERSION` dans `sw.js` + bandeau « Nouvelle version disponible » |
| Page blanche au lancement | Appli inutilisable | Erreur d'import : lire la console F12 |

---

## 6. Découpage en lots

### 6.1 Principes
- Chaque lot livre une appli utilisable et testable.
- Dans un lot : M, puis S, puis C.
- Je valide chaque lot (recette, section 9.6) avant de passer au suivant.

### 6.2 Vue d'ensemble
```mermaid
flowchart LR
    L0["L0 Socle et connexion"] --> L1["L1 Activites"]
    L1 --> L2["L2 Tableau de bord"]
    L2 --> L3["L3 Agenda"]
    L3 --> L4["L4 Programmation"]
    L4 --> L5["L5 Profil"]
    L5 --> L6["L6 Ressenti et bien-etre"]
    L6 --> L7["L7 Cartes"]
    L7 --> L8["L8 Objectif et plan"]
    L8 --> LA["LA Analyse d'une activite"]
    LA --> LP["LP Performances"]
    LP --> LC1["LC1 Charge et forme calculees"]
    LC1 --> LC2["LC2 Materiel"]
    LC2 --> LC3["LC3 Analyse recalculee"]
```

| Lot | But | Fonctions | Exigences clés |
|---|---|---|---|
| **L0 Socle et connexion** | Prouver que l'appli parle à Intervals.icu | F-01 à F-04 | ENF-12, 13, 14, 15, 21, 22, 23 |
| **L1 Activités** | Parcourir mes activités | F-10 à F-14 | ENF-06, 08, 09, 11, 18, 25 |
| **L2 Tableau de bord** | Tout voir en ouvrant l'appli | F-20 à F-25 | ENF-09, 10 |
| **L3 Agenda** | Voir le prévu et le réalisé | F-30 à F-35 | ENF-20 |
| **L4 Programmation** | Programmer une séance qui arrive sur la montre | F-40 à F-47 | ENF-07, 24 |
| **L5 Profil** | Voir mes totaux, seuils et zones | F-50 à F-54 | |
| **L6 Ressenti et bien-être** | Noter mon ressenti au même endroit que mes données | F-60 à F-63 | ENF-07 |
| **L7 Cartes** | Voir mes parcours | F-70, F-71 | ENF-12, 26 |
| **L8 Objectif et plan** | Préparer une course par blocs de séances et une surcharge progressive | F-80 à F-89 | ENF-05, 07, 11 |
| **LA Analyse d'une activité** | Comprendre une séance en détail (graphiques, zones, intervalles, courbe) | F-100 à F-106 | ENF-02, 09, 11, 19, 25 |
| **LP Performances** | Suivre mes meilleures performances par sport et leur évolution | F-110 à F-116 | ENF-09, 11, 19 |
| **LC1 Charge et forme calculées** | L'appli calcule la charge de chaque séance et la forme, bilan de la semaine | F-120 à F-124, F-131 | ENF-09, 11, 24 |
| **LC2 Matériel** | Suivre l'usure du vélo et des chaussures | F-125 à F-128, F-133 | ENF-07, 11, 24 |
| **LC3 Analyse recalculée** | L'analyse d'une séance et les records calculés par l'appli | F-129, F-130 | ENF-09, 11, 24 |
| **LCO Coach** | Programmer les séances de mon père en surveillant sa charge ; il les voit dans son écran Entraîneur | F-140 à F-146 | ENF-07, 11, 13 |
| **LD Disponibilités** | Caler mes séances autour du travail et des cours | F-150 à F-159, F-166, F-167 | ENF-02, 12, 17, 24 |
| **LG Tous les sports** | Une appli générale, avec de vraies séances de renfo | F-160 à F-165 | ENF-05, 07, 24 |
| **LS Seuils** | Estimer SV1 et SV2, en tirer des zones et vérifier le modèle polarisé | F-170 à F-175 | ENF-09, 11, 24 |

**Mise en ligne (GitHub Pages)** : quand je le décide, après L2 au plus tôt. Nécessaire pour installer l'appli sur mon téléphone.

---

## 7. Critères de réussite

| ID | Indicateur | Seuil | Mesure |
|---|---|---|---|
| R-01 | Séance du jour visible à l'ouverture | 0 action | Test manuel |
| R-02 | Programmer une séance structurée | < 1 min | Chronométré sur 3 séances |
| R-03 | Séance programmée présente sur la montre | 100 % des séances testées | Test réel |
| R-04 | J'ouvre l'appli plutôt que l'appli Suunto ou le site Intervals.icu | La plupart des jours d'entraînement | Bilan d'usage après 4 semaines |
| R-05 | Note globale | ≥ 4/5 | Bilan d'usage |
| R-06 | Données perdues | 0 | Intervals.icu fait foi |

**Bilan d'usage (après 4 semaines)** : écran le plus utile ? le plus pénible ? ce qui me manque ? ce que je fais encore dans l'appli Suunto ou sur le site ? note sur 5.

---

## 8. Glossaire
| Terme | Définition |
|---|---|
| Intervals.icu | Plateforme d'analyse d'entraînement, source de toutes les données de l'appli |
| Clé API | Mot de passe technique qui donne accès à mon compte Intervals.icu : à protéger |
| Événement | Élément du calendrier Intervals.icu (une séance prévue est un événement) |
| Wellness | Données quotidiennes d'Intervals.icu : forme, fatigue, sommeil, poids |
| CTL / ATL / TSB | Forme de fond (42 j) / fatigue récente (7 j) / fraîcheur = CTL - ATL |
| RPE | Effort perçu, de 1 (très facile) à 10 (maximal) |
| SuuntoPlus Guides | Fonction Suunto qui affiche sur la montre les séances envoyées par Intervals.icu |
| PWA | Application web installable, qui fonctionne hors ligne |
| SV1 / SV2 | Premier et second seuil ventilatoire : limite haute de l'endurance facile / effort soutenu le plus dur à tenir ; estimés ici, pas mesurés |
| CORS | Règle des navigateurs qui autorise ou non un site à appeler une API |

---

## 9. Spécifications communes

### 9.1 Écrans et navigation
| ID | Écran | Route | Lot |
|---|---|---|---|
| E-00 | Bienvenue (sans identifiants) | `#/bienvenue` | L0 |
| E-01 | Tableau de bord | `#/accueil` | L2 (vide en L0-L1 : lien vers Activités) |
| E-02 | Activités (fil) | `#/activites` | L1 |
| E-03 | Détail d'une activité | `#/activite/{id}` | L1 |
| E-04 | Agenda | `#/agenda?vue=mois\|semaine\|30j&date=AAAA-MM-JJ` | L3 |
| E-05 | Programmer une séance | `#/seance/nouvelle?date=…` (`&faite=1` : séance déjà faite, `&depuis=ID` : séance prévue que je déclare faite ; `?activite=ID` : modifier une séance faite), `#/seance/{id}` | L4 |
| E-06 | Profil | `#/profil` | L5 |
| E-07 | Réglages | `#/reglages` (icône engrenage sur Profil, ou directe avant L5) | L0 |
| E-08 | Bilan du jour | `#/bilan?date=…` | L6 |
| E-09 | Objectif et plan | `#/objectif?bloc=N` (`&voir=bloc` ou `&voir=semaine` pour y descendre) ; Mes séances : `#/seance-type/nouvelle` (`?bloc=N&jour=J&heure=hh:mm` pour la placer), `#/seance-type/{id}` ; placement : `#/placer?bloc=N&jour=J&heure=hh:mm`, `#/emplacement?bloc=N&n=K` | L8 |
| E-18 | Importer un plan fait avec Claude (ouvert depuis Objectif et plan) | `#/importer-plan` | L8 |
| E-13 | Matériel (ouvert depuis le Profil) ; détail d'un matériel | `#/materiel`, `#/materiel/{id}` | LC2 |
| E-14 | Contrôle des calculs (ouvert depuis Réglages, pendant la transition) | `#/controle` | LC1 |
| E-12 | Performances (ouvert depuis le Profil) | `#/performances?sport=VELO\|CAP\|NATATION` (records de tous les temps, D-35) | LP |
| E-11 | Historique de la forme (ouvert uniquement depuis le widget Forme de l'accueil) | `#/forme?periode=6s\|3m\|1a` (3 mois par défaut) | L2 |
| E-15 | Coach (ouvert depuis le Profil) ; l'éditeur E-05 y écrit dans le calendrier de l'athlète | `#/coach?athlete=ID` ; `#/seance/nouvelle?athlete=ID&date=...`, `#/seance/{id}?athlete=ID` (ID vérifié : `i` facultatif + chiffres) | LCO |
| E-16 | Entraîneur (côté athlète, ouvert depuis le Profil ou l'accueil) | `#/entraineur` | LCO |
| E-17 | Mes disponibilités (ouvert depuis la semaine de l'agenda ou le Profil) | `#/disponibilites` | LD |
| E-19 | Importer des captures (ouvert depuis Mes disponibilités) | `#/importer-captures` | LD |
| E-20 | Répartition des semaines (ouvert depuis l'aperçu du plan) | `#/repartition` | L8 |
| E-21 | Seuils SV1 et SV2 (ouvert depuis le Profil) | `#/seuils?sport=CAP\|VELO\|NATATION` | LS |
| E-10 | Mes séances (banque de séances par sport et par type, ouverte depuis le Profil) | `#/seances?sport=CODE` (filtre facultatif) ; l'éditeur ouvert d'ici revient ici (`?retour=seances`) | L8 |

**Navigation (D-76)** : un lien est un `<a href="#/...">` ; dans le code, `ouvrir`, `terminerVers` (après une action) ou `noterAdresse` (même écran) de `ui/navigation.js`, jamais `location.hash =` ni `history` directement. Bouton retour : `boutonIcone('retour', ..., { href: écran parent })`.

**Barre de navigation flottante (bas)** : Accueil · Agenda · Programmer (bouton central +) · Activités · Profil. Les onglets des lots non livrés sont masqués.

### 9.2 Objets internes (produits par `api/`)
| Objet | Champs principaux |
|---|---|
| Activite | `id`, `date`, `heure`, `sport`, `titre`, `duree_s`, `distance_m`, `denivele_m`, `fc_moy`, `fc_max`, `puissance_moy_w`, `charge`, `rpe`, `ressenti`, `a_gps` |
| SeancePrevue | `id`, `date`, `sport`, `titre`, `duree_s`, `distance_m`, `description`, `blocs` (si construite dans l'appli) |
| Forme | `date`, `ctl`, `atl`, `tsb` |
| Bilan | `date`, `fatigue`, `sommeil`, `douleur`, `poids_kg`, `commentaire` |
| Athlete | `nom`, `seuils` par sport, `zones` par sport |

### 9.3 Sports
| Sport | Code | Couleur (sombre / clair) | Icône SVG | Types Intervals.icu (à confirmer) |
|---|---|---|---|---|
| Natation | NATATION | #3FA7FF / #0B6BC2 | nageur et vagues | natation piscine et eau libre |
| Vélo | VELO | #FF7A1A / #C2410C | vélo | vélo route, home trainer, VTT, gravel |
| Course | CAP | #3DDC84 / #0B7F43 | coureur | course route, trail, tapis |
| Renfo | RENFO | #B98CFF / #7C3AED | haltère | musculation, renforcement |
| Enchaînement | ENCHAINEMENT | #FFD23F / #8A6A00 | flèches en boucle | multisport, transition |
| Repos | REPOS | #A3ABB3 / #5F6870 | lune | note de repos |
| Autre | AUTRE | #F28CC6 / #B0307A | étoile | tout le reste (marche, randonnée...) |

La correspondance exacte vit dans `logique/sports.js` et est testée. Les icônes sont des SVG dessinés en local (`ui/icones.js`) ; aucun emoji (D-20, `docs/design.md`).

### 9.4 Formats d'affichage
- Durée : `1:39:34` (h:mm:ss) au-delà d'une heure, `45:12` sinon.
- Distance : km avec 2 décimales (`48,38 km`), m pour la natation (`1 500 m`).
- Vitesse : vélo en km/h ; allure : course en min/km, natation en min/100 m.
- Forme (F-23), phrase selon TSB : > 5 « Frais » ; -10 à 5 « Équilibré » ; -30 à -10 « En charge » ; < -30 « Fatigue élevée ».

### 9.5 Messages
| ID | Texte |
|---|---|
| M-01 | « Connexion réussie : bonjour {nom} ! » |
| M-02 | « Identifiants refusés. Vérifie ton identifiant athlète et ta clé API. » |
| M-03 | « Hors ligne. Données du {jj/mm} à {hh:mm}. » |
| M-04 | « Connexion nécessaire pour modifier tes séances. » |
| M-05 | « Supprimer cette séance de ton calendrier ? » |
| M-06 | « Se déconnecter ? Ta clé, le cache et tes disponibilités seront effacés de cet appareil. Tes données d'entraînement restent enregistrées en ligne. » |
| M-07 | « Le serveur ne répond pas. Réessaie dans un instant. » |
| M-08 | « Aucune activité pour l'instant. Vérifie que ta montre Suunto est bien synchronisée. » |
| M-09 | « Accès refusé à cet athlète. Il doit te désigner comme coach et autoriser l'accès API aux coachs dans ses réglages Intervals.icu. » |

### 9.6 Recette d'un lot
Pour chaque lot, la commande `/recette Lx` produit le tableau des tests du lot :
- **Automatiques** : `node --test` passe ; chaque fonction pure du lot a ses tests.
- **Navigateur** (webapp-testing si disponible) : aucune erreur console, parcours principaux du lot, états chargement, vide et erreur.
- **Réseau** : aucune requête hors des domaines autorisés (ENF-12) ; clé absente de la console.
- **À faire par moi** : tests sur téléphone et sur la montre.

### 9.7 Critères d'acceptation par lot
| Lot | Je considère le lot terminé quand... |
|---|---|
| L0 | Je saisis ma clé, je vois « Connexion réussie : bonjour {mon nom} » ; une mauvaise clé affiche M-02 ; « Se déconnecter » efface tout |
| L1 | Mes vraies activités Suunto s'affichent avec les bons chiffres (comparés à l'appli Suunto) ; le détail s'ouvre ; en mode avion, le fil reste visible avec M-03 |
| L2 | En ouvrant l'appli, je vois séance du jour, dernière activité, durée du mois et forme, en moins d'une seconde depuis le cache |
| L3 | Les vues mois et semaine montrent prévu et réalisé ; les totaux correspondent à Intervals.icu |
| L4 | Je crée une séance structurée en < 1 min ; elle apparaît dans Intervals.icu **structurée** ; elle arrive sur ma montre |
| L5 | Mes totaux et seuils correspondent à Intervals.icu |
| L6 | Le RPE saisi dans l'appli apparaît sur l'activité dans Intervals.icu ; le bilan du jour apparaît dans ses données wellness |
| L7 | Le tracé de ma dernière sortie vélo s'affiche correctement |
| LA | Sur une vraie sortie vélo et une vraie course, les onglets montrent les mêmes valeurs qu'Intervals.icu (résumé, intervalles, zones, meilleurs efforts) ; le curseur lit toutes les courbes au même instant ; l'écran reste fluide sur mon téléphone |
| LC1 | La charge de mes vraies séances et ma forme calculées par l'appli sont proches de celles d'Intervals.icu (écarts expliqués) ; le premier calcul reste supportable sur mon téléphone ; le lundi, le bilan de la semaine est juste |
| LC2 | Mon vélo, mes chaussures et leurs pièces affichent les bons kilomètres ; une pièce usée déclenche l'alerte ; « Remplacé » remet le compteur à zéro |
| LC3 | Zones, meilleurs efforts et records calculés par l'appli correspondent à ceux d'Intervals.icu sur mes vraies séances |
| LP | Mes courbes de puissance et d'allure et mes meilleurs efforts correspondent à ceux d'Intervals.icu pour chaque période ; la comparaison de deux périodes est lisible sur mon téléphone |
| LCO | Mon père me désigne comme coach : il apparaît sur mon écran Coach avec sa forme et sa charge ; une séance que je lui programme arrive dans son calendrier Intervals.icu, sur sa montre et dans son écran Entraîneur ; une semaine trop chargée déclenche l'alerte |
| LS | Sur mes vraies séances, SV1 et SV2 de chaque sport sont plausibles et cohérents avec mes sensations et mes tests ; les zones et la répartition des semaines se comprennent sans aide |
| L8 | Je définis ma course et mes objectifs, je construis mes blocs avec Mes séances, l'aperçu montre le volume qui monte de bloc en bloc, les séances arrivent dans Intervals.icu puis sur ma montre, et une régénération ne touche pas mes séances manuelles |

---

## 10. Journal des décisions

| N° | Date | Décision |
|---|---|---|
| D-88 | 31/12/2026 | Correction F-101, F-105, F-129, F-130 : sur l'axe Distance, des traits repartaient au départ. Cause : la montre ne donne pas de distance à chaque seconde (souvent aux changements d'intervalle) et un point absent était lu comme 0 km ; les allers-retours n'y sont pour rien. Le point est désormais placé entre ses voisins selon le temps, et la distance ne recule jamais (`completerDistance`, `logique/analyse.js`). Le même trou arrêtait la recherche des meilleurs temps par distance pour la suite de la séance : corrigé, `VERSION_EFFORTS` passe à 2, les résumés des 12 derniers mois sont refaits au prochain calcul. |
| D-87 | 31/12/2026 | F-176 et F-20, à ma demande : axe vertical gradué sur le graphique de la Séance du jour (accueil), en min/km pour la course, min/100 m pour la natation, watts à vélo. Une graduation par limite de zone du profil, chaque zone gardant la même hauteur : l'échelle n'est donc pas régulière. Une allure exacte est placée à sa hauteur. Sans seuil dans le profil, pas d'axe. Les autres graphiques ne changent pas. |
| D-86 | 31/12/2026 | F-176, à ma demande : une zone seule ne dit pas à quelle allure aller. Les bornes viennent des seuils et zones du profil (F-54), jamais d'une valeur inventée : sans seuil, l'éditeur dit lequel ajouter. À vélo, les watts et non la vitesse, qui dépend du vent, du relief et du home trainer. Cadence (`cadence`, tr/min, 30 à 150) seulement si je l'ai donnée : pas de cadence conseillée par zone ; en course, elle reste dans les consignes. Envoyée après la cible, « - 10m Z2 90rpm » : la syntaxe du guide officiel (sujet 123701) est montrée avec une cible en % de FTP ; à vérifier en réel avec une zone et avec la FC. Une plage donne son milieu. Pas de cible sur les cartes ni dans les listes, à ma demande : je la veux en ouvrant la séance. Séance ouverte en lecture : titre, graphique et étapes chiffrées en premier ; les champs des blocs et le texte envoyé n'apparaissent qu'avec le crayon. Une séance en texte montre de même les étapes lues dans sa description (F-168). Athlète coaché : zones sans chiffres, ses seuils ne sont pas lus. Nouveau fichier : `logique/cibles.js` (remplace `plageAllure`). |
| D-85 | 29/12/2026 | Écrans allégés et évolution des zones, à ma demande. Exercices et consignes d'une séance repliés sur l'accueil, l'agenda, les écrans Coach et Entraîneur et l'aperçu du plan (modifie l'affichage de F-137 et F-161) : un appui les déplie en entier ; une note d'une ligne reste visible. Bilan du jour et Mes disponibilités tiennent sur une ligne, aides de l'agenda raccourcies. Écran Seuils : explications, semaines, FC selon l'allure et tests repliés. F-175 : les trois zones dessinées dans le temps, limites SV1 et SV2 avec leur marge, en allure ou puissance ou en FC ; « Voir depuis mes débuts » lit tout l'historique (choix gardé avec le cache, reprise possible, arrêt après trois lots en échec) ; un point tous les 30 jours, plus espacés au-delà de 40 points. L'estimation du jour ne dépend que des 12 derniers mois. Texte du bloc Aujourd'hui remis dans la couleur prévue sur fond de sport (contraste, ENF-19). |
| D-84 | 29/12/2026 | F-113 abandonnée à ma demande : plus de tableau de fréquence cardiaque sur l'écran Performances, ni de lecture de `hr-curves`. Les records de puissance et d'allure et l'eFTP restent. La FC reste dans le résumé gardé par séance (pas de recalcul) et sert toujours aux seuils SV1 et SV2. |
| D-83 | 29/12/2026 | Lot LS (F-170 à F-175), à ma demande : estimer SV1 et SV2 sans mesure de lactate ni de gaz. **Lecture seule** : les seuils et zones du Profil ne sont pas remplacés (ils servent à la charge et aux cibles envoyées à la montre). Fenêtre de 90 jours, 12 mois lus. SV2 : intensité critique (efforts maximaux de 3 à 20 min), effort maximal de 20 à 60 min ramené à 40 min, FC de cet effort, et repère de 91 % de la FC max. Un effort ne compte comme maximal que si la FC atteint 93 % de la FC max (90 % jusqu'à 5 min) et si la séance n'a pas continué à la même intensité ; sinon il ne donne qu'un minimum. SV1 : part habituelle de SV2 (course 82 %, méta-analyse de 26 études ; vélo 70 %, tiré de deux études ; natation 93 %, étude d'élite élargie), dérive cardiaque (limite de 5 %, repère d'usage non validé : indice faible), et repère de 80 % de la FC max. Indices combinés selon leur précision ; la marge s'élargit quand ils se contredisent et ne vise qu'un ordre de grandeur (environ 8 chances sur 10). Vérifié sur des athlètes simulés dont les seuils sont connus (`tests/reference/athlete-simule.js`), pas contre un test de laboratoire. Pas de point de cassure de la FC (méthode Conconi, contestée). Temps par zone d'après la FC, l'allure en natation. Indice de polarisation : Treff 2019. Vélo sans capteur de puissance : FC seulement. Un résumé par séance (`seuils:{id}`, `VERSION_SEUILS`), flux non gardés, deux téléchargements à la fois (D-49). Numéros F-168, F-169, D-78 et D-80 réservés à une autre branche. Nouveaux fichiers : `logique/seuils.js`, `logique/intensites.js`, `api/seuils.js`, `ui/seuils.js`. |
| D-82 | 29/12/2026 | F-32 complété, à ma demande : une activité faite remplace la séance prévue au lieu de s'afficher à côté, dans l'agenda (mois, semaine, 30 jours) et dans la Séance du jour de l'accueil. Lien donné par Intervals.icu (`paired_event_id`) d'abord ; il peut manquer : sinon même jour et même sport, la plus proche en durée puis en heure, une activité par séance, et au moins un tiers de la durée prévue (un court trajet à vélo ne remplace pas une sortie longue). Sous l'activité, un lien « Prévu : ... » ouvre la séance prévue. Rien n'est supprimé ni modifié dans Intervals.icu. La course objectif et le repos gardent leur place. Les volumes « réalisé sur prévu » (accueil, bilan) ne changent pas. Écran Coach : la séance du jour déjà faite n'est plus comptée deux fois dans la charge ; écran Entraîneur : même règle pour « faite ». `rapprocher` remplace `marquerFaites` (`logique/seance-faite.js`). |
| D-81 | 28/12/2026 | Agenda (F-32, F-33, complète D-79), à ma demande : les ronds par sport du récap d'une période à venir sont en pointillé, pour dire que c'est prévu ; le réalisé garde un trait plein. Vingt tirets, un tiret coloré par tranche de 5 % du temps. |
| D-80 | 28/12/2026 | F-169, à ma demande : je raisonne en min/km pour la course. Une étape de course peut porter une allure exacte (`allure_s`, secondes au km), lue dans la description, saisie dans l'éditeur ou donnée par un plan importé (`allure`). Elle part à la place de la zone, « - 1km 4:05/km Pace » (syntaxe vérifiée dans le guide du forum officiel, sujet 123701). Une fourchette donne son milieu. Les zones affichent leurs allures selon le profil quand la cible est l'allure. Le texte ne garde pas la zone : elle est recalculée avec l'allure seuil pour le graphique et la progression du plan. Un bloc avec une allure exacte est tout entier en cible allure. L'allure seuil de course doit être dans le profil, sinon c'est signalé. Séance d'un athlète coaché : allures exactes seulement. À vérifier en réel : arrivée de l'allure sur la montre. Nouveau fichier : `logique/allures.js`. |
| D-79 | 28/12/2026 | F-33 complété, à ma demande : une semaine à venir (ou un mois, ou 30 jours) affiche le même récap que la semaine en cours, calculé sur les séances prévues : durée, distance, nombre de séances et bulles par sport en km. Une séance ou une étape en durée n'a pas de km : ils sont estimés avec ma vitesse moyenne réelle du sport sur 90 jours (relue une fois par jour), sinon une vitesse par défaut, et l'écran le dit ; en natation, une récupération en durée compte sans distance. Une distance totale donnée par Intervals.icu est gardée si elle compte aussi les étapes en durée. Pas de dénivelé prévu. La période en cours garde le réalisé. D-78 est réservé à F-168. Nouveau fichier : `logique/volume-prevu.js`. |
| D-78 | 28/12/2026 | F-168, à ma demande. Lecture par règles sur l'appareil (`logique/description-seance.js`), sans service tiers (ENF-12). Lus : répétitions, séries imbriquées, 30/30, alternances, pyramides, récupérations, échauffement et retour au calme, texte dicté sans ponctuation. Zone d'un effort : valeur chiffrée (W, %, allure, bpm) comparée aux seuils et zones du profil, sinon les mots (seuil, tempo, VO2...), sinon le titre, sinon la durée de l'effort. Tout ce qui est supposé est listé sous « À vérifier ». La description reste dans les consignes, car les étapes portent une zone et non les watts exacts. Dans l'éditeur, les étapes partent avec la séance sauf si je choisis « Garder le texte simple » ; une séance déjà enregistrée en texte propose « Enregistrer ce plan structuré » et n'est jamais modifiée sans appui. Le renfo n'est pas concerné, ni un texte déjà au format d'Intervals.icu. Module chargé à part : ses expressions régulières demandent Safari 16.4, un appareil plus ancien garde le reste de l'appli. |
| D-77 | 27/12/2026 | Modifier une séance faite (F-165), à ma demande : la distance changée ne s'enregistrait pas. Causes : une séance saisie à la main n'avait aucun bouton pour la modifier, et une séance prévue déjà faite restait modifiable sans rien changer à ce qui avait été fait ; de plus une séance prévue (F-43) dont la description contient des étapes garde le total calculé par Intervals.icu, alors que l'appli annonçait un succès. Désormais : « Modifier la séance » sur le détail d'une séance saisie à la main (`source` = MANUAL ou étiquette `faite-`), avec l'éditeur E-05 (`?activite=ID`) ; seuls les champs changés partent (`PUT /activity/{id}`), et la réponse est contrôlée : un champ non gardé est nommé à l'écran. Une séance prévue déjà faite le dit et mène à la séance faite. Une durée ou une distance effacée part à null. Distance : « 1 500 », « 1500 m » et « 1,5 » (km, natation comprise) sont acceptés. Une activité venue de la montre ne se modifie toujours pas. À vérifier en réel : champs gardés par Intervals.icu. |
| D-76 | 27/12/2026 | Bouton retour sans boucle, à ma demande (remplace la règle de D-28 pour l'écran Objectif et la fin de D-71) : il ramène toujours à l'écran précédent, à la même hauteur dans la page. Cause des boucles : certains boutons retour rouvraient l'écran parent comme une nouvelle page, d'autres reculaient dans l'historique, et les deux se renvoyaient l'un à l'autre. Désormais tous les liens passent par `ui/navigation.js` ; le chemin suivi est gardé dans l'historique du navigateur, un cran par écran, et un écran n'y est jamais deux fois (rouvrir un écran déjà dans le chemin y remonte). Un écran terminé (séance créée, supprimée) est remplacé. Changer de semaine, d'onglet ou de filtre n'ajoute pas de cran. Le geste retour du téléphone fait la même chose. L'écran parent (adresse du bouton) ne sert que si l'appli est ouverte directement sur un écran. Chaque écran a aussi sa propre zone : un écran quitté qui finit de charger ne réapparaît plus par-dessus le suivant. Nouveaux fichiers : `logique/navigation.js`, `ui/navigation.js`. |
| D-75 | 27/12/2026 | F-167, à ma demande : déplacer les séances au doigt dans l'agenda. La séance prend sa place tout de suite, l'envoi se fait derrière, un à la fois ; en cas d'échec elle revient et c'est dit. Appui maintenu 350 ms, comme dans la semaine type (geste partagé), pour garder le défilement et le balayage de F-159. Pendant le geste : jour et heure visés en haut de l'écran, en rouge avec le nom du créneau occupé ; en bas, « Semaine précédente » et « Semaine suivante » (même jour, même heure, et la vue suit). Vue mois : l'heure est gardée ; s'il y a plusieurs séances ce jour-là, on choisit laquelle au relâchement. Une séance déjà faite, une activité et la course ne se déplacent pas. Renvoyer le plan remet ses séances à l'horaire du plan : c'est dit dans la confirmation. Nouveaux fichiers : `logique/deplacement.js`, `ui/deplacement.js`, `ui/seance-glissee.js`. |
| D-74 | 27/12/2026 | F-166, à ma demande : exporter mes disponibilités en texte. Chaque créneau porte le nom de son horaire ou de son calendrier (cours, entreprise) ; les cours séparés de 15 min au plus sont réunis, pour que la pause du midi ressorte ; les semaines identiques qui se suivent sont réunies ; la date du dernier créneau de chaque calendrier dit jusqu'où il est rempli. Les titres des créneaux sont dans le texte ; les adresses de calendrier, liens et e-mails n'y sont jamais. Le texte reste sur l'appareil jusqu'à ce que je le colle. Nouveau fichier : `logique/export-disponibilites.js`. |
| D-73 | 27/12/2026 | F-137, pour entrer un plan daté de 20 semaines fait avec Claude. Les consignes sont écrites à la fin du texte de séance, sur une ligne « Consignes : » sans tiret (pas d'étape pour Intervals.icu) ; elles sont relues à part dans `description` (`contenuVersTexte`, `texteVersContenu`). Au plus 250 séances différentes par import (100 avant) ; nouvel essai après une réponse 429 seulement (sinon risque de doublon). Si Intervals.icu raccourcit la description du dossier, les blocs d'avant sont remis et l'écran le dit. Sans allure seuil, une étape en distance occupe son temps à une allure moyenne pour le placement et les chevauchements (`dureeOccupee_s`). Les plans personnels restent hors du dépôt. À vérifier en réel : consignes sur la montre et longueur acceptée pour la description du dossier. |
| D-72 | 27/12/2026 | F-135 et F-136, à ma demande. À l'import, chaque séance gênée va au créneau libre le moins éloigné, entre 6 h et 22 h, à partir de lundi prochain : même jour d'abord, puis un jour voisin, de préférence sans autre séance ni repos ; un enchaînement (heures qui se suivent, ou vélo puis course sans heure) reste collé ; une séance sans heure en reçoit une (18 h en semaine, 10 h le week-end si c'est libre). Sans créneau assez long, elle reste en place et c'est signalé. L'horaire le plus fréquent devient celui de la semaine type ; les semaines différentes sont gardées dans l'emplacement (`semaines` : `{ lundi: { jour, heure } }` ou `{ retiree: true }`), format de la préparation version 4 seulement dans ce cas, qu'une ancienne version refuse sans rien effacer. Changer le jour ou l'heure dans la semaine type vaut pour tout le bloc et efface ces horaires à part. Si le plan est décalé, ils ne s'appliquent plus et l'aperçu signale les séances gênées. Les durées se règlent toujours dans le bloc. Nouveaux fichiers : `logique/repartition.js`, `ui/repartition.js`. |
| D-71 | 27/12/2026 | F-159, à ma demande : glisser d'une semaine à l'autre. Le contenu suit le doigt et la période visée s'affiche ; il faut un quart de la largeur ou un geste vif, sinon la page revient en place. Un geste vertical ou en diagonale fait défiler ; les bandes qui défilent à l'horizontale et les 20 px du bord de l'écran (geste retour du téléphone) sont laissés de côté ; relâcher n'ouvre ni l'heure ni la séance sous le doigt. Les flèches restent. L'adresse change sans passer par le routeur, qui remonte en haut de la page. Nouveaux fichiers : `logique/geste.js`, `ui/balayage.js`. |
| D-70 | 27/12/2026 | F-158, à ma demande : ne plus taper les dates et les heures. Horaire enregistré avec `heures` (`[{ jours, debut, fin }]`) et `dates` (liste, ou null = toutes les semaines) ; les horaires d'avant et ceux des captures sont lus tels quels (`heuresDe`) et convertis quand on les modifie. Gestes : sur le calendrier, un geste vertical fait défiler la page, un geste horizontal sélectionne (toutes les dates entre le début et la fin) ; sur la grille des heures, le doigt peint toujours, la colonne des heures à gauche sert à défiler. Demi-heure près au doigt, 5 h à minuit affichés. Le premier jour touché décide si le geste ajoute ou retire. Nouveaux fichiers : `logique/horaires.js`, `ui/horaire.js`, `ui/calendrier-dates.js`, `ui/grille-heures.js`. |
| D-69 | 27/12/2026 | Durée d'une séance (F-40, F-165, modifie D-40), à ma demande : le champ part de 00:00 au lieu d'être vide, car sur iPhone la roue d'un champ vide s'ouvre sur l'heure actuelle. 00:00 veut dire « sans durée » : la durée estimée est gardée pour des exercices, elle est demandée pour une autre séance faite, et le champ est masqué en lecture. L'heure de début ne change pas. |
| D-68 | 27/12/2026 | F-156 et F-157, à ma demande. Un horaire garde une liste `periodes` (`[{ du, au }]`, vide = toute l'année) à la place de `du` et `au` ; les anciens horaires sont lus sans rien perdre (`periodesDe`). Captures : même principe que D-64, l'appli n'appelle pas Claude (dépôt public, pas de clé possible, ENF-12 et CSP inchangées) ; les captures sont jointes dans Claude, pas dans l'appli. Réponse JSON contrôlée champ par champ, lignes illisibles montrées et laissées de côté. Tous les créneaux datés vont dans un seul calendrier « Emploi du temps (captures) » ; réimporter une semaine remplace ses créneaux, les autres semaines restent. Polytech Nantes est bien dans la version 1 (edt.univ-nantes.fr/polytech, vérifié le 27/12/2026 à travers le relais sur 4 groupes) : le lien à coller est celui de la page du groupe ; message d'erreur et aide précisés, page .xml acceptée. Nouveaux fichiers : `logique/periodes.js`, `logique/import-captures.js`, `ui/periodes.js`, `ui/import-captures.js` ; `objetJson` partagé dans `logique/import-plan.js`. |
| D-67 | 27/12/2026 | Bulles par sport de l'Agenda (F-33, modifie D-66), à ma demande : kilomètres au lieu de la durée, en km pour tous les sports, natation comprise (une décimale, aucune à partir de 100 km). Un sport sans distance (renfo) garde sa durée. L'anneau reste la part du temps, seule mesure commune à tous les sports. |
| D-66 | 24/12/2026 | F-33 complété, à ma demande : sous le total de l'Agenda, une bande compacte avec les sports pratiqués sur la période, du plus au moins pratiqué : icône entourée d'un anneau (part du temps), durée et nom. Affichée dans les vues mois, semaine et 30 jours : `anneauSport` dans `ui/composants.js`. |
| D-65 | 22/12/2026 | F-165, à ma demande : noter une séance faite, pas seulement la programmer. L'éditeur a un choix « À faire / Déjà faite » (d'office « Déjà faite » pour un jour passé). La séance faite est une activité d'Intervals.icu : `POST /athlete/{id}/activities/manual` (corps `Activity`), `DELETE /activity/{id}` ; endpoints lus dans une copie de la spécification OpenAPI (paquet npm `intervals-icu-api` 0.4.0, intervals.icu n'étant pas accessible depuis l'environnement de développement), le premier confirmé par le forum officiel (sujet 24003). Champs envoyés : `start_date_local` (minuit = sans heure), `type`, `name`, `moving_time`, `elapsed_time`, `distance`, `description`, `icu_rpe`, `paired_event_id`, `external_id` ; ceux qui manquent dans la réponse sont renvoyés une fois par `PUT`. Étiquette `faite-...` : seules ces activités peuvent être supprimées dans l'appli, après confirmation ; elle évite aussi un doublon après un envoi resté sans réponse. Exercices et commentaire partagent la description, séparés à la lecture. Une séance prévue rattachée à une activité est affichée « Fait » (agenda, accueil). `schema_version` passe à 9. À vérifier en réel : champs gardés à la création et charge calculée. Nouveau fichier : `logique/seance-faite.js`. |
| D-64 | 22/12/2026 | F-134 ajouté à L8, à ma demande : entrer directement dans l'appli un plan fait avec Claude. L'appli n'appelle pas Claude (dépôt public, pas de clé possible, ENF-12 et CSP inchangées) : elle fournit une consigne à copier (format JSON, date du jour, objectif actuel), je colle la réponse entière et l'appli y retrouve le plan. Chaque valeur est contrôlée ; une erreur bloque l'import et peut être copiée pour Claude. Le format suit les blocs de D-59 (semaine type, semaines de travail et de coupure, minutes par sport) ; des séances différentes chaque semaine donnent un bloc par semaine. Renforcement : blocs `EXERCICES` de `logique/renforcement.js`. Enregistrement : objectif, puis séances une à une (200 ms de pause, D-49), puis blocs en une écriture ; une séance déjà présente à l'identique est réutilisée, donc un import interrompu se reprend sans doublon. Programme sans course (F-164) : sport AUTRE, l'affûtage enregistré n'est pas touché. Blocs actuels remplacés (après confirmation) ou gardés avec le plan à la suite. L'envoi dans le calendrier reste celui de F-85, après vérification de l'aperçu. Nouveaux fichiers : `logique/import-plan.js`, `ui/import-plan.js`. |
| D-63 | 22/12/2026 | Lot LG (F-160 à F-164), à ma demande : l'appli devient générale et s'appelle « Mon entraînement » (l'adresse, la base locale `triathlon-app` et le dossier « Mes séances (appli triathlon) » gardent leur nom pour ne rien perdre). Renfo : nouveau type de bloc `EXERCICES` (`logique/renforcement.js`), réservé au sport RENFO et jamais mélangé aux blocs d'endurance. Texte sans ligne en « - » pour qu'Intervals.icu n'y lise pas d'étapes ; la durée estimée (3 s par répétition, 1 min de repos si non précisé) est envoyée dans `moving_time`. À vérifier en réel : durée gardée par Intervals.icu et affichage sur la montre. Mes sports : réglage de l'appareil (`mesSports`). Sans course : objectif de sport AUTRE (ou RENFO), toujours enregistré en `RACE_A` ; dernier jour du programme inclus. La montre par défaut n'est plus la Suunto ; un appareil déjà connecté garde son nom. |
| D-62 | 21/12/2026 | F-155, à ma demande : voir l'emploi du temps en réglant les séances, avec une alerte. Les alertes utilisent les vraies dates du bloc et la durée de la séance chaque semaine ; elles préviennent, elles n'empêchent rien. Sans objectif (pas de dates), la grille montre la semaine en cours. Nouveau fichier : `ui/emploi-du-temps.js`. |
| D-61 | 21/12/2026 | Comparaison d'une séance (F-105), à ma demande : plus de comparaison aux 42 derniers jours (modifie D-57), seulement les records depuis toujours, nommés « All time » dans l'appli (onglet Courbe et écran Performances). |
| D-60 | 21/12/2026 | F-154 : mise à jour automatique des calendriers par un relais, choix fait le 21/12/2026. Un Worker Cloudflare gratuit (`relais/worker.js`, à coller dans mon compte, non publié avec l'appli) rend les fichiers .ics que les navigateurs ne peuvent pas lire directement (CORS). Il accepte seulement les adresses de calendrier de edt.univ-nantes.fr et calendar.google.com, demandées par l'appli ; il n'enregistre rien et ne contient aucun secret ; l'adresse demandée voyage dans le corps (une adresse secrète de Google ne va pas dans les journaux). Les liens restent sur l'appareil. L'adresse du relais se met dans `ADRESSE_RELAIS` (`js/api/relais.js`) et dans `connect-src` (`index.html`) ; tant qu'elle est vide, l'ajout par lien est masqué. Relais installé le 21/12/2026 : https://dawn-fire-5a35.quentin-monnier-04.workers.dev/. Nouveaux fichiers : `logique/lien-calendrier.js`, `api/relais.js`. |
| D-59 | 21/12/2026 | L8, plan par blocs simplifié, à ma demande : la montée en charge n'est plus automatique, je la choisis. Carte « Mon plan » : temps par sport de chaque semaine sur tout le plan, liste des blocs à déplacer (poignée à glisser, flèches du clavier), à supprimer ou à ajouter (remplace les onglets). Bloc ouvert : semaines de travail, semaines de coupure (0 à 3) et leur volume en % de la dernière semaine de travail, tableau du temps par sport et par semaine avec total, « Monter chaque semaine » pour le remplir. Un sport laissé au temps de ses séances placées n'est pas enregistré et suit la semaine type. Quand le temps augmente : « Plus d'endurance » (corps de séance en Z1, Z2 ou sans zone allongé, répétitions inchangées, par défaut) ou « Plus de tout » (ancienne règle mixte). Coupure et affûtage réduisent durées et répétitions de la dernière semaine de travail. Semaine type : séances à glisser (appui maintenu au doigt, quart d'heure) et à retirer depuis la liste ; bouton « Retirer de ce bloc » visible sans le crayon. Remplace le non-objectif « glisser-déposer » de D-22. Blocs enregistrés avant : ancien calcul gardé à l'identique tant que le bloc n'est pas réenregistré. Format de la préparation : version 3 dès qu'un bloc est réglé à la main (`coupures`, `coupure_pct`, `progression`, `t`), qu'une ancienne version de l'appli refuse sans rien effacer. Nouveaux fichiers : `logique/progression.js`, `ui/plan-global.js`, `ui/glisser.js`. |
| D-58 | 21/12/2026 | Lot LD Disponibilités (F-150 à F-153) ajouté à ma demande. Nantes Université : l'emploi du temps « version 1 » (edt.univ-nantes.fr) donne un lien ICS par groupe, sans clé API ; Google Agenda exporte ses calendriers en .zip de fichiers .ics. Choix : import de fichier lu sur l'appareil, sans nouveau service (ENF-12 et CSP inchangées) ; pas de mise à jour automatique pour l'instant. Horaires et calendriers sont gardés seulement sur l'appareil (exception à 4.1 : ce ne sont pas des données d'entraînement) : à saisir sur chaque appareil, conservés quand le cache est vidé, effacés par « Se déconnecter » (M-06 complété). Import : 30 jours passés à 400 jours à venir ; événements annulés ou marqués « disponible », fériés, vacances et congés ignorés ; lecture vérifiée le 21/12/2026 sur 8 vrais calendriers de groupes de l'IUT de Nantes ; ni Nantes ni Google Agenda n'autorisent la lecture directe depuis le navigateur (CORS, vérifié le 21/12/2026) : une mise à jour automatique demanderait un relais (5.7) ; répétitions, exceptions et fuseaux gérés. Une séance sans durée compte 1 h. Nouveaux fichiers : `logique/disponibilites.js`, `logique/ics.js`, `api/disponibilites.js`, `ui/disponibilites.js`, `ui/semaine.js`. |
| D-01 | 22/11/2026 | CDC v2.0 : abandon de la v1.0 (appli locale à saisie manuelle). Intervals.icu devient la source unique des données. |
| D-02 | 22/11/2026 | Ressenti et bien-être stockés **dans Intervals.icu** (tout au même endroit, visible partout). *Choix par défaut, à confirmer.* |
| D-03 | 22/11/2026 | Cartes de parcours **incluses, en dernier lot (L7)**, avec Leaflet en local et des tuiles OpenStreetMap. *Choix par défaut, à confirmer.* |
| D-04 | 22/11/2026 | Méthode de la v1.0 conservée : lots, traçabilité, JS sans framework, français, couleurs par sport, tests `node --test`. |
| D-05 | 22/11/2026 | Pas de saisie hors ligne : l'écriture demande du réseau (ENF-07). Évite les conflits de synchronisation. |
| D-06 | 22/11/2026 | Design inspiré de l'appli Suunto : thème sombre par défaut, cartes, barre de navigation flottante. Liberté de l'assistant sur les détails. |
| D-07 | 22/11/2026 | Serveur local lancé avec `--bind 127.0.0.1` (accès limité au PC). |
| D-08 | 22/11/2026 | Test CORS réussi : Intervals.icu accepte les appels depuis le navigateur (en-tête `Authorization` autorisé, origine renvoyée telle quelle, y compris pour une origine GitHub Pages). Plan B (relais) inutile. |
| D-09 | 22/11/2026 | Arborescence ajustée en L0 : `api/session.js` (identifiants, connexion, déconnexion ; l'affichage ne reçoit jamais la clé), `logique/connexion.js` (contrôle des identifiants, en-tête d'authentification), `logique/messages.js` (messages 9.5), `js/version.js` (`VERSION_APP`), `creer_icones.py` (icônes). |
| D-10 | 22/11/2026 | L1 : ajout de `logique/activites.js` (filtre, fusion des pages, zones, validité du cache). Fil chargé par pages de 20 (`limit` + `newest`), avec `fields` limité aux champs des cartes. Durée affichée = temps en mouvement (`moving_time`), sinon temps total. Champ `a_gps` reporté à L7 (champ de position à vérifier dans la documentation). Le cache est vidé à chaque nouvelle connexion. |
| D-11 | 22/11/2026 | L2 : ajout de `api/tableau.js` (chargement groupé du tableau de bord, mis en cache), `logique/dates.js`, `logique/forme.js`, `logique/totaux.js`, `logique/graphique.js`. « Durée ce mois-ci » comparée au mois précédent **à la même date** (comparaison juste en cours de mois). CTL, ATL arrondis à l'entier comme sur Intervals.icu, TSB = CTL - ATL. Séances prévues lues dans la catégorie `WORKOUT`. Le mini-calendrier (F-24) ouvrira l'Agenda quand l'écran Agenda existera (L3). |
| D-12 | 22/11/2026 | L3 : ajout de `api/agenda.js` (cache par période) et `logique/agenda.js`. Adresse de l'agenda complétée d'un paramètre facultatif `jour` (jour choisi dans la vue mois, F-34), en plus de `vue` et `date` (9.1). Vue 30 jours : seuls les jours avec du prévu ou du réalisé sont listés. Le mini-calendrier de l'accueil ouvre l'agenda du mois (widget entier cliquable, ENF-17). Le bouton retour du détail d'une activité revient à l'écran précédent. |
| D-13 | 22/11/2026 | L4, cible des blocs : chaque bloc choisit sa cible (FC, allure ou puissance) ; par défaut allure en course et natation, FC ailleurs. Texte de séance au format natif Intervals.icu, syntaxe vérifiée sur le forum officiel (fils 1163 et 9973) : `- ` pour une étape, `m` = minutes, `mtr` = mètres, `km`, `Série Nx` entourée de lignes vides, `Z4` = puissance, `Z4 HR` = FC, `Z4 Pace` = allure. |
| D-14 | 22/11/2026 | L4, choix d'organisation : `ui/programmer.js` (E-05), `api/bibliotheque.js` (F-47), `logique/seance.js` (blocs vers texte et relecture du texte produit par l'appli). Une séance créée sur le site s'ouvre en mode « simple » avec sa description intacte. Séance structurée : pas de description libre (le texte envoyé est uniquement la séance). Repos (F-46) = note du calendrier dont le titre commence par « Repos » ; les autres notes ne sont pas affichées. Sports programmables : natation, vélo, course, renfo, autre, repos. Après une écriture, les caches du tableau de bord et de l'agenda sont vidés. |
| D-15 | 23/11/2026 | L5 : ajout de `api/profil.js` (réglages par sport via `GET /athlete/{id}/sport-settings`, activités de l'année, mis en cache) et `logique/profil.js`. Unités vérifiées sur le forum officiel : `threshold_pace` en m/s, `power_zones` en % de la FTP, `pace_zones` en % de l'allure seuil, `hr_zones` en bpm (borne haute). Proportion par sport calculée sur la durée. Nom de la montre stocké dans `reglages` (défaut « Suunto 9 Baro »), réglable dans Réglages. Réglages ouverts depuis l'engrenage du Profil (onglet Profil ajouté à la barre). |
| D-16 | 23/11/2026 | L6 : ajout de `logique/ressenti.js` (échelles, contrôles, rappel F-63) et de l'écran `ui/bilan.js` (E-08). Champs et échelles vérifiés (spécification OpenAPI et forum officiel) : RPE = `icu_rpe` (1-10), ressenti = `feel` (1 = très bien ... 5 = mauvais), commentaire = `description` de l'activité (modifiable, contrairement aux messages), écrits par `PUT /activity/{id}`. Bilan = `PUT /athlete/{id}/wellness/{date}` : `fatigue`, `sleepQuality`, `soreness` (1 à 4, 1 = meilleur état ; la valeur 0 citée par certaines sources n'est pas proposée), `weight`, `comments`. Un appui sur un choix déjà sélectionné le retire (valeur effacée dans Intervals.icu). Le fil demande désormais `icu_rpe` ; `schema_version` du cache passe à 2. Hors ligne : boutons désactivés avec M-04 (ENF-07). Accès au bilan par une carte de l'accueil. |
| D-17 | 23/11/2026 | L7 : D-03 confirmé (tuiles OpenStreetMap). Leaflet 1.9.4 copié dans `lib/leaflet/` (empreintes SHA-256 conformes aux valeurs officielles), chargé seulement à l'ouverture d'une carte. Tracé lu par `GET /activity/{id}/map` (`latlngs`), mis en cache sans expiration (un tracé ne change pas) et allégé à 3000 points ; une coupure GPS découpe le tracé en segments. `a_gps` = `stream_types` contient `latlng` (champ ajouté au fil ; `schema_version` passe à 3). Aperçu du fil (F-71) dessiné en SVG sans tuiles, chargé quand la carte devient visible, pour limiter les requêtes. CSP : `img-src` autorise `tile.openstreetmap.org` ; les tuiles envoient l'origine en Referer (exigé par OpenStreetMap). Sur téléphone, la carte se zoome à deux doigts ; un doigt fait défiler la page. Nouveaux fichiers : `logique/carte.js`, `ui/carte.js`. |
| D-18 | 23/11/2026 | Ajout du lot L8 (objectif, semaine type, surcharge progressive), hors CDC initial. Conception : `docs/superpowers/specs/2026-11-23-objectif-semaine-type-design.md` ; plan : `docs/superpowers/plans/2026-11-23-objectif-semaine-type.md`. Objectif = événement `RACE_A` (triathlon = type `Transition`). Semaine type = dossier `FOLDER` « Semaine type (appli triathlon) » de la bibliothèque, jour dans les étiquettes `jour-1` à `jour-7`, repos étiqueté `repos`, réglages en clair dans la description du dossier ; ces séances ne sont pas proposées comme modèles (F-47). Séances du plan créées par `POST events/bulk` avec `external_id` `plan-{objectif}-s{n}-{date}-{i}`, régénérées par `bulk-delete` à partir du lundi suivant (semaine en cours intacte). Valeurs par défaut : hausse 8 points, 3 semaines, coupure 70 %, affûtage 70 % puis 50 % de la dernière semaine de hausse, plafond proposé 1,5 fois la semaine type. Arrondis : minute (5 min au-delà d'une heure), répétitions entières, 100 m en natation, 500 m ailleurs. La date de début est enregistrée au premier envoi (numérotation stable). Nouveaux fichiers : `logique/plan.js`, `api/objectif.js`, `api/semaine-type.js`, `api/plan.js`, `ui/objectif.js` ; l'éditeur `ui/programmer.js` gère aussi les séances types. |
| D-19 | 23/11/2026 | L8, extension (conception `docs/superpowers/specs/2026-11-23-agenda-planificateur-design.md`) : heure facultative sur toutes les séances (`start_date_local` avec l'heure, minuit = sans heure ; séance type : étiquette `heure-hh:mm`) ; un déplacement garde l'heure ; séances d'un jour du plan triées par heure. Semaine type affichée en grille de 5 h à 23 h (1 h = 48 px, bloc d'au moins 24 px, chevauchements côte à côte, ligne « Sans heure » avec un bouton + par jour), toucher une case vide crée une séance à l'heure pleine. Graphique des blocs (SVG) dans l'éditeur, l'aperçu du plan et la Séance du jour : largeur = durée, hauteur et couleur = zone, étape en distance sans allure seuil = durée estimée (allures par défaut CAP 3, VÉLO 8, NATATION 1 m/s) et barre en pointillés. Nouveaux fichiers : `logique/grille.js`, `logique/graphique-seance.js` ; `api/profil.js` fournit `lireAlluresSeuil`. |
| D-20 | 24/11/2026 | Design E validé sur maquettes (`docs/maquettes/E-Accueil.dc.html`, `E-Activites.dc.html`) : fond noir, Archivo, cartes discrètes, couleur réservée aux sports. Système décrit dans `docs/design.md`, variables en tête de `css/style.css`. Police Archivo tirée du dépôt officiel Google Fonts, réduite (graisses 500 à 900, caractères latins) et convertie en woff2 dans `fonts/` avec sa licence OFL ; CSP `font-src 'self'`. Icônes SVG dessinées en local (`ui/icones.js`, barre de navigation dans `index.html`), plus aucun emoji ; `icone` de `logique/sports.js` devient un nom d'icône. Nouvelles couleurs de sport (enchaînement jaune, repos gris, autre rose) ; mode clair automatique selon le téléphone (`prefers-color-scheme`), contrastes vérifiés ≥ 4,5:1 ; choix manuel dans Réglages ajouté ensuite (D-23). Accueil réordonné comme la maquette (bloc Aujourd'hui, dernière activité, forme avec jauge, tuiles Mois et Semaine, puis bilan, calendrier, objectif). Fonctions pures ajoutées pour l'affichage : `positionJauge`, `numeroSemaine`, `libelleJourCourt`, `formaterDateCourte`, `decouperUnite`, `totauxSemaine`. Aucune fonction modifiée. Numéro D-20 et non D-08 (déjà pris par le test CORS). |
| D-21 | 24/11/2026 | Audit de sécurité. Aucun secret trouvé dans le code ni dans l'historique git (46 commits). Corrigé : paramètre `?date=` de l'éditeur vérifié avant d'être inséré dans la page (injection HTML) ; toutes les valeurs de l'API échappées, y compris les nombres, zones, dates et heures (`formaterDate`, `formaterJourMois`) ; `.gitignore` ajouté ; confirmation avant de remplacer un plan déjà envoyé ; refus de s'ouvrir dans une iframe ; `_config.yml` exclut `docs/` (maquettes qui chargent Google Fonts), `tests/` et les fichiers de travail de GitHub Pages ; noms inventés dans les tests ; lien OSM en `noreferrer`. Choix : l'interface reste construite par gabarits HTML, avec échappement obligatoire contrôlé par `tests/securite.test.js` (pas de réécriture en `textContent`). Laissés volontairement : adresse e-mail des commits (choix de Quentin), départ et arrivée des parcours non masqués (appli personnelle, connexion prévue plus tard), pas de bornes hautes sur les durées et distances saisies. Règles permanentes ajoutées en 0.3 et à la recette. |
| D-22 | 24/11/2026 | L8, évolution (conception `docs/superpowers/specs/2026-11-24-blocs-bibliotheque-objectifs-design.md`, plan `docs/superpowers/plans/2026-11-24-blocs-bibliotheque-objectifs.md`) : la semaine type unique devient une bibliothèque « Mes séances » et des blocs ayant chacun sa grille (approche A : séances = séances de bibliothèque du dossier renommé « Mes séances (appli triathlon) » ; blocs et réglages = JSON après un en-tête dans la description du dossier ; description illisible = aucune écriture). Volume : le bloc 1 part de sa grille, chaque bloc monte de `hausse` points du volume du bloc 1, coupure en dernière semaine sauf pour le dernier bloc, le bloc suivant repart en heures du niveau de la dernière hausse (sa grille est mise à l'échelle), affûtage sur la grille du dernier bloc. Le plan se cale à rebours depuis la course (plus de date de début ni de semaines de hausse par bloc) ; chaque envoi demande confirmation. Migration automatique fidèle : autant de blocs que de cycles de l'ancien plan, `coupure` forcée sur un dernier cycle complet, vérifiée contre l'ancien calcul (gardé comme référence figée dans `tests/reference/ancien-plan.js`). Objectifs de course (F-89) : ligne gérée par l'appli dans la description de la course (texte libre conservé), temps total dans `time_target` (à vérifier en réel). Mes séances proposées comme modèles (F-47), sauf les repos. Nouveaux fichiers : `logique/blocs.js`, `logique/objectifs-course.js`, `api/preparation.js` (remplace `api/semaine-type.js`), `ui/blocs.js`, `ui/placement.js`. |
| D-23 | 24/11/2026 | ENF-16 terminé : choix du thème dans Réglages (Automatique, Clair, Sombre), appliqué tout de suite et enregistré dans le store `reglages` (champ `theme`, déjà prévu en 4.2). Attribut `data-theme` sur `<html>` lu par `css/style.css` ; sans attribut, la page suit le téléphone. La couleur de la barre du navigateur suit le choix. « Se déconnecter » efface aussi ce réglage (retour en automatique). Nouveaux fichiers : `logique/theme.js`, `ui/theme.js`. |
| D-24 | 24/11/2026 | Banque de séances accessible depuis le Profil : carte « Mes séances » qui ouvre l'écran E-10 (`#/seances`, `ui/seances.js`), avec la même liste que dans Objectif et plan (`sectionMesSeances`). Ouvert depuis cet écran, l'éditeur de séance (`#/seance-type/...?retour=seances`, valeur contrôlée) revient à `#/seances` après un enregistrement ou une suppression ; le placement dans un bloc reste dans Objectif et plan. Aucune nouvelle fonction de données (F-88). |
| D-31 | 26/11/2026 | Ajout de deux lots après L8, validés le 26/11/2026 : LA « Analyse d'une activité » (F-100 à F-106, onglets de E-03) et LP « Performances » (F-110 à F-116, nouvel écran E-12). Numéros décalés : F-80 à F-89 et E-09 à E-11 étaient déjà pris. Données uniquement depuis l'API, endpoints relevés dans la spécification OpenAPI officielle (https://intervals.icu/api/v1/docs) : `GET /activity/{id}/streams` (`types`), `/intervals`, `/power-curve`, `/pace-curve`, `/hr-curve`, `/power-histogram`, `/hr-histogram`, `/pace-histogram`, `/best-efforts` ; `GET /athlete/{id}/power-curves`, `/pace-curves`, `/hr-curves` (`type`, `curves`, `newest`) ; wellness `sportInfo.eftp` (F-115) ; `route_id` et `GET /athlete/{id}/activities?route_id=` (F-106). Absents de l'API : activités « similaires » par type de séance, historique de l'allure seuil et de la CSS. À confirmer sur le forum officiel avant usage : noms des flux (`watts`, `heartrate`...) et codes de période du paramètre `curves`, absents de la spécification. Graphiques en SVG dessiné à la main ; réduction des points par une fonction pure qui garde les pics. Pas de calcul d'analyse refait dans l'appli (1.7). Affichage : gabarits HTML avec `echapperHtml` (D-21, contrôlé par `tests/securite.test.js`), choix confirmé pour ces lots. Pas de captures de référence : design E seul. |
| D-57 | 21/12/2026 | Performances depuis toujours, à ma demande (F-105, F-130 ; remplace le choix des 12 mois de D-48). Onglet Courbe d'une séance (vélo, course, natation) : la séance est comparée à la fois aux 42 derniers jours (pointillés) et au record depuis toujours (trait plein, `curves=all`) ; colonnes « 42 j » et « Record » dans les meilleurs efforts, et la liste des records battus ou égalés. Écran Performances avec « Appli » : les 12 derniers mois restent calculés par l'appli, réunis aux records d'avant lus dans les courbes d'Intervals.icu (période `r.2000-01-01.` jusqu'à la veille des 12 mois), sans retélécharger des années de séances ; si cette lecture échoue, l'écran dit qu'il s'arrête à 12 mois et aucun record « depuis toujours » n'est annoncé. L'eFTP reste sur un an. Nouvelles fonctions `valeurCourbe`, `meilleureCourbe`, `comparerEfforts`, `fusionnerRecords` (`logique/performances.js`). |
| D-56 | 21/12/2026 | F-133 ajouté à LC2, à ma demande : ma chaîne sert dehors et sur home trainer, alors que chaque cassette ne sert que d'un côté. Le home trainer est un deuxième matériel de type Bike (ex. « Home trainer ») ; la même pièce est placée dans les `component_ids` des deux vélos, ce qu'Intervals.icu permet (« You can add the same component instance to more than one gear item », forum officiel, sujet 21708). La pièce additionne les séances de tous ses vélos depuis sa pose ; elle s'affiche sous chacun avec le même compteur, et « Remplacé » vaut pour tous. Un vélo retiré garde ses km dans la pièce ; décocher un vélo les enlève. Cases à l'ajout d'une pièce et sur sa page. Cache du matériel marqué `format: 2`, rechargé s'il est plus ancien. |
| D-55 | 03/12/2026 | Import de séances (F-132), à ma demande : plusieurs fichiers à la fois et archives .zip. L'archive est lue sur l'appareil (aucun service tiers, aucune bibliothèque : répertoire central lu à la main, décompression par l'API standard `DecompressionStream('deflate-raw')`) ; 5 Mo et 100 fichiers au plus, 1 Mo par séance, dossiers, fichiers cachés et autres formats ignorés, chiffrement refusé. Une séance à la fois vers Intervals.icu avec une pause de 200 ms (D-49) ; arrêt sur erreur d'identifiants ou de réseau, sinon un fichier refusé est listé et l'import continue. Bilan par sport (« 18 séances importées : 10 course, 8 natation ») ; chaque séance est rangée dans Mes séances selon le sport donné par la conversion. Nouvelles fonctions `estZip`, `entreesZip`, `extraireZip`, `bilanImport` (`logique/import-seance.js`). |
| D-54 | 03/12/2026 | Objectif et plan (F-84, F-88), à ma demande, plus ergonomique : sous la grille du bloc ouvert, carte « Montée en charge » (barres empilées du temps par zone Z1 à Z5 et sans zone, courbe du volume avec durée et % de chaque semaine du bloc, hausses et coupure, tirées du plan calculé ; tableau du temps par zone) ; sans objectif, seule la semaine de la grille. Grille : titre de la séance dans chaque case et liste « Séances de la semaine » (jour, heure, titre complet, durée) qui ouvre la séance. Conception : `docs/superpowers/specs/2026-12-03-montee-en-charge-bloc-design.md`. Nouveau fichier : `logique/montee-charge.js` (`tempsParZone`, `semainesDuBloc`, `geometrieMonteeCharge`). |
| D-53 | 02/12/2026 | Objectif (F-80, F-87), à ma demande : « Supprimer l'objectif » est visible sans passer par le crayon. Supprimer l'objectif retire toutes les séances de tous les plans à partir d'aujourd'hui (séance du jour comprise ; une activité déjà faite reste) envoyés par l'appli (étiquette `plan-`), y compris celles d'un ancien objectif, puis l'objectif ; les séances manuelles et celles du coach (`coach-`) restent. Nouvelle fonction `supprimerTousLesPlans` (`api/plan.js`). |
| D-52 | 01/12/2026 | Lot LCO (F-140 à F-146) ajouté à ma demande : mon père utilise l'appli avec son propre compte et me désigne comme coach. Vérifié dans la spécification OpenAPI : `GET /athletes` liste les athlètes suivis ou coachés (moi compris) ; l'athlète règle `follower_api_access` (NONE, COACHES, FOLLOWERS) ; un Event porte `created_by_id`, `external_id`, `icu_training_load` et `load_target` ; une Activity porte `paired_event_id`. Ma clé API sert pour ses données (`/athlete/{son id}/...`) ; rien n'est stocké en dehors de la liste id + nom (la réponse de `/athletes` contient d'autres champs personnels, jetés à la conversion). Alerte de surcharge au même seuil que F-131 (130 %). Limite connue : dans l'éditeur, les allures affichées sous le graphique sont les miennes ; les cibles en % de seuil sont appliquées par Intervals.icu avec ses seuils à lui. Fonctionnement réel de l'accès coach à vérifier avec son compte. |
| D-51 | 27/11/2026 | F-132 (import de fichier) ajouté à ma demande, rattaché à L8 (Mes séances, F-88) : bouton « Importer un fichier » sur l'écran Mes séances ; le fichier est lu sur l'appareil (aucun autre site contacté, ENF-12), vérifié (`logique/import-seance.js` : format .zwo, .mrc, .erg ou .fit, 1 Mo au plus ; texte envoyé tel quel, .fit en base64) puis converti par Intervals.icu (`POST /athlete/{id}/workouts` avec `filename` et `file_contents` ou `file_contents_base64`, spécification OpenAPI) dans le dossier Mes séances, avec l'étiquette de l'appli. Profil : une seule carte « Seuils », une ligne par sport (résumé et crayon qui déplie les champs et les zones) ; carte « Zones » supprimée (zones modifiables avec le crayon). |
| D-50 | 27/11/2026 | Deuxième audit de sécurité (code ajouté depuis D-21 : lots LA, LP, LC1 à LC3, matériel). Rien de grave trouvé : CSP inchangée et stricte ; ni `eval`, ni `new Function`, ni `setTimeout` avec une chaîne, ni attribut `on...`, ni style en ligne, ni `console` ; toutes les données de l'API insérées dans le HTML sont échappées (vérifié au-delà de la liste du test : noms de matériel, titres, libellés, diagnostics) ; paramètres d'adresse des nouveaux écrans contrôlés (`onglet`, `periode`, `sport`, `bloc`, `n`, identifiant de matériel seulement cherché, jamais inséré) ; écritures destructrices confirmées (retirer un matériel, « Remplacé ») ; nouveaux essais limités (D-49) ; « Se déconnecter » vide tous les stores, nouveaux réglages compris ; aucun secret dans l'historique (hors `lib/`), aucun fichier d'activité ni coordonnée GPS dans le dépôt. Renforcé : `tests/securite.test.js` contrôle aussi `message`, `label`, `parent`, `activite_id`, `bornes`, `methode`. Laissés volontairement : prénom et nom d'utilisateur GitHub dans CLAUDE.md et `docs/` (dépôt public à mon nom). Corrigé en même temps : la carte de l'accueil passait au-dessus de la barre de navigation (couches de Leaflet isolées, z-index 0). |
| D-49 | 27/11/2026 | Correction LC1 et LC3 : « Calculer » affichait « Le serveur ne répond pas » (nombreuses requêtes de flux à la suite ; probable limite de requêtes d'Intervals.icu, une seule erreur arrêtait tout). Désormais deux séances à la fois avec une pause de 200 ms entre deux lots ; nouvel essai après 2 s puis 5 s en cas d'erreur passagère (pas de réponse, 429, 5xx ; trois essais au plus, `requeteAvecReprise`) ; une séance encore en échec est passée sans être gardée et reprise au calcul suivant ; message indiquant le nombre de séances manquantes. |
| D-48 | 27/11/2026 | LC3 codé (choix : records sur les 12 derniers mois). Calculs de l'appli à partir des flux (`logique/efforts.js`, `VERSION_EFFORTS` 1, flux à 1 point par seconde) : meilleures moyennes par durée (sommes cumulées ; un trou vaut 0 pour la puissance, écarte la fenêtre pour la FC), meilleurs temps par distance (deux curseurs), temps par zone (bornes : % de la FTP, bpm, % de la vitesse seuil, de la séance sinon des réglages ; pauses de plus de 15 s comptées 1 s), histogrammes 25 W et 5 bpm. Avec « Appli » : onglets Zones et Courbe du détail d'une séance (comparaison des 42 jours tirée des résumés), écran Performances (records des 12 derniers mois, W/kg avec le poids de la séance du record) ; l'eFTP reste celle d'Intervals.icu. Un résumé léger par séance (`resume:{id}`) ; « Calculer » (Calculs de l'appli) calcule charges et résumés ; un seul téléchargement des flux par séance pour la charge et le résumé, dans un sens comme dans l'autre. Nouveaux fichiers : `logique/efforts.js`, `api/efforts.js`. |
| D-47 | 27/11/2026 | Correction LC2 : le compteur d'une pièce partait du jour même malgré une date de pose ancienne. Cause : la date de remise à zéro du rappel d'Intervals.icu (`last_reset`), probablement mise au jour de création du rappel, l'emportait sur la date de pose. Désormais une pièce compte depuis sa date de pose seulement ; « Remplacé » met sa date de pose à aujourd'hui (et remet aussi le rappel à zéro chez Intervals.icu). Un vélo ou des chaussures comptent toutes leurs séances, sans bouton « Remplacé » (une nouvelle paire est un nouveau matériel : retirer l'ancienne, ajouter la nouvelle). |
| D-46 | 27/11/2026 | Correction LC2 : changer la date d'un matériel ne faisait rien (format de `purchased` non documenté). L'appli envoie la date seule, puis, si Intervals.icu refuse (400 ou 422), la date avec l'heure `T00:00:00` (une seule nouvelle tentative) ; elle relit le matériel après l'envoi et affiche un message si la date n'a pas été gardée. « Sans date de pose » est enregistré comme le 01/01/2000 et lu comme « sans date » (toute date jusqu'à ce jour), Intervals.icu pouvant refuser une date vide ou en mettre une à sa place. |
| D-45 | 27/11/2026 | LC2 : la date de pose d'une pièce est facultative (vide : la pièce compte toutes les sorties du vélo ; elle n'était proposée qu'à la date du jour, d'où des pièces à 0 km) et modifiable sur la page de la pièce, comme la date d'achat d'un vélo ou de chaussures (`purchased` du Gear, relu puis renvoyé complet). |
| D-44 | 27/11/2026 | Correction LC2 : les kilomètres ignoraient les sorties antérieures à la date d'achat saisie (un vélo ajouté le jour même restait à 0 km). Les séances des 5 dernières années sont lues ; un vélo ou des chaussures comptent toutes leurs séances (depuis leur dernier remplacement pour l'usure) ; une pièce compte toujours depuis sa pose. |
| D-43 | 27/11/2026 | LC2 codé. Matériel rangé dans Intervals.icu (`/athlete/{id}/gear`, pièces par `component_ids`, limite d'usure = rappel `GearReminder.distance` nommé « Usure »), kilomètres et usure calculés par l'appli (`logique/materiel.js`) : somme des séances du matériel (`Activity.gear.id`) ; une pièce compte les séances du vélo qui la porte depuis sa pose ou son dernier remplacement (`last_reset`). Écran E-13 depuis le Profil : vélos et chaussures en service, pièces avec barre d'usure (rouge et « À changer » à 100 %), « Remplacé » (`PUT .../reminder/{id}?reset=true&snoozeDays=0`, après confirmation), ajout de matériel et de pièces (limites proposées : chaîne 3 000 km, pneu 4 000, plaquettes 3 000, cassette 9 000, cales 5 000, chaussures 700), page d'un matériel (nom, limite au crayon, retirer). F-127 : choix du matériel sur le résumé d'une séance de vélo ou de course (`PUT /activity/{id}` avec `gear.id`). F-128 : rappel discret sur l'accueil, matériel relu au plus toutes les 6 h. À confirmer en réel : distances des rappels en mètres, écriture de `gear` sur une activité. |
| D-42 | 27/11/2026 | LC1 codé. Charge par séance (`logique/charge.js`, `VERSION_CALCUL` 1) : puissance normalisée (moyenne glissante 30 s, puissance 4) et heures x IF² x 100 ; course : vitesse moyenne / vitesse seuil, au carré ; natation : / CSS, au cube ; FC : somme de (FC / FC seuil)² par seconde ; RPE : IF = 0,5 + 0,05 x RPE. Ordre : vélo puissance, FC, RPE ; course allure, puissance, FC, RPE ; natation allure, FC, RPE ; autres FC, RPE. Seuils de la séance (`icu_ftp`, `lthr`, `threshold_pace`), sinon réglages actuels. Forme : moyennes exponentielles 42 et 7 jours depuis 150 jours d'historique, TSB = CTL - ATL. Calcul au fil de l'eau (`api/charge.js`) : flux téléchargés seulement pour la puissance ou la FC, non gardés ; une ligne légère par séance (`charge:{id}`, clé = version, seuils, RPE, durée, distance). Écran E-14 « Calculs de l'appli » depuis Réglages : calcul avec progression, comparaison avec Intervals.icu (forme du jour, charge par séance, écart moyen), choix des chiffres affichés (réglage `calculs`, Intervals.icu par défaut). Avec « Appli » : forme de l'accueil et son historique (150 jours au plus) calculés par l'appli. F-124 : seuils et zones modifiables dans le Profil (crayon), réglages du sport relus puis renvoyés complets avec les champs modifiés. F-131 : bilan de la semaine passée en haut de l'accueil, du lundi jusqu'à sa fermeture (réglage `bilanSemaineLu`), charge de la source choisie. |
| D-41 | 27/11/2026 | Validé le 27/11/2026, avec le bilan de la semaine ajouté à LC1 (F-131). Intervals.icu reste le serveur (données brutes, réglages, montre) mais l'appli fait les calculs, pour pouvoir changer de source un jour sans tout refaire (remplace l'exclusion « calculs d'analyse refaits dans l'appli » de 1.7). Trois lots après LP : LC1 charge et forme (F-120 à F-124, bilan de la semaine F-131), LC2 matériel (F-125 à F-128), LC3 analyse recalculée (F-129, F-130). Vérifié dans la spécification : chaque activité porte son matériel (`gear` : `id`, `name`, `distance`) et les seuils de son époque (`icu_ftp`, `lthr`, `threshold_pace`) ; matériel et pièces par `/athlete/{id}/gear` (types Bike, Shoes, Chain, Tyre, BrakePads, Cassette, Cleats...) ; seuils modifiables par `PUT /athlete/{id}/sport-settings/{id}`. Sur le téléphone, seuls les résultats légers sont gardés (quelques Mo) ; le détail d'une séance est retéléchargé à la demande. Les chiffres de l'appli peuvent différer un peu de ceux d'Intervals.icu : comparaison affichée pendant la transition (F-123). |
| D-40 | 27/11/2026 | Programmation (F-40) : la durée d'une séance simple se choisit avec la même roue que l'heure (champ `type="time"`, `hh:mm`, au plus 23:59), au lieu d'un texte à taper. Fonction pure `formaterDureeChamp` (`logique/seance.js`). |
| D-39 | 27/11/2026 | F-116 abandonnée à ma demande : plus de widget « Records récents » sur l'accueil ; le champ `icu_achievements` n'est plus demandé dans le fil (ENF-11), `schema_version` passe à 8. |
| D-38 | 27/11/2026 | Fin des lots LA et LP. Correction de la recette LA : calcul des W/kg déplacé dans `logique/performances.js` (`formaterWkg`). F-113 : FC maximale tenue sur 1, 5, 20 min et 1 h par sport (`GET /athlete/{id}/hr-curves.json`, `secs` et `values` en bpm). F-115 : eFTP de la dernière année (wellness, `fields=id,sportInfo`, `SportInfo.eftp` par `type`), valeur actuelle, écart et petite courbe, pour le vélo et la course. F-116 : widget « Records récents » de l'accueil (30 derniers jours, 4 au plus), lu dans `icu_achievements` (schéma `IcuAchievement` : `BEST_POWER` avec `watts` et `secs`, `FTP_UP` et `LTHR_UP` avec `value` ; `BEST_PACE` : `pace` sans unité documentée, le `message` d'Intervals.icu est affiché tel quel), champ ajouté au fil ; `schema_version` passe à 7. Graphiques des courbes et comparaison de périodes non faits (écran simplifié, D-35). Textes des nouveaux écrans sans mention d'Intervals.icu (D-27). |
| D-37 | 27/11/2026 | LA, deuxième partie. F-105 : l'onglet « Top » devient « Courbe » (l'ancienne adresse `?onglet=top` y mène) : courbe de la séance en échelle logarithmique comparée aux 42 derniers jours, puis les meilleurs efforts. Puissance de la séance lue dans `GET /athlete/{id}/activity-power-curves.json` (`oldest` = `newest` = jour de l'activité, `type`) : réponse sans ambiguïté (`secs` et, par activité, `id` et `watts`), au lieu de `/activity/{id}/power-curve` (deux tableaux `values` et `watts` non documentés). Sans puissance : courbe d'allure de la séance (temps converti en vitesse pour le dessin). 42 jours : `power-curves` ou `pace-curves` avec `curves=42d`. F-104 : histogrammes de puissance (`power-histogram`, tranches de 25 W) et de FC (`hr-histogram`, 5 bpm) dans l'onglet Zones, barres placées à leur valeur ; histogramme d'allure non fait (unité de `start` non documentée pour `pace-histogram`). F-106 : « Même parcours » sous le résumé, par `GET /athlete/{id}/activities-around` (`activity_id`, `route_id` de l'activité), activités Strava vides ignorées. |
| D-36 | 27/11/2026 | Mises à jour fiables (risque 5.7) : le service worker télécharge les fichiers d'une nouvelle version sans passer par le cache HTTP (`cache: 'reload'` ; GitHub Pages garde les fichiers 10 min, une nouvelle version pouvait garder d'anciens écrans), `sw.js` enregistré avec `updateViaCache: 'none'`, et l'appli cherche une nouvelle version chaque fois qu'elle revient au premier plan. |
| D-35 | 26/11/2026 | Performances simplifié à ma demande : records de tous les temps seulement (plus de choix de période ni de comparaison), puissance en W et en W/kg côte à côte, sans colonne de date ni lien vers l'activité. |
| D-34 | 26/11/2026 | Top de la séance en course et natation : les meilleurs temps par distance viennent de la courbe d'allure de la séance (`GET /activity/{id}/pace-curve.json`, `distance` en m et `values` entiers = temps en s selon la spécification ; temps invraisemblable écarté), une seule requête, au lieu de best-efforts sur le flux de vitesse (qui ne renvoyait rien chez moi). Un résultat vide n'est plus gardé en cache ; un « détail technique » s'affiche quand Intervals.icu ne renvoie rien. Lot LP commencé : écran E-12 Performances (carte dans le Profil), onglets Vélo, Course, Natation, périodes 42 jours, 90 jours, cette année, tout (codes `42d`, `90d`, `r.AAAA-01-01.AAAA-MM-JJ`, `all` de la description de l'endpoint), tableau des records (F-114) lus dans `GET /athlete/{id}/power-curves.json` et `/pace-curves.json` (`type` Ride, Run, Swim) : puissance de 1 s à 2 h en W ou W/kg (`weight` de la courbe), temps par distance, date et lien vers l'activité (table `activities`). Restent : graphiques des courbes, comparaison de deux périodes, FC (F-113), eFTP (F-115). Nouveaux fichiers : `logique/performances.js`, `api/performances.js`, `ui/performances.js`. |
| D-33 | 26/11/2026 | LA, suite : onglet « Top » (F-105, première partie) : meilleurs efforts de la séance par `GET /activity/{id}/best-efforts` (spécification : `stream`, `duration` en s ou `distance` en m, `count` ; réponse `efforts[]` avec `average`, `duration`, `distance`, `start_index`, `end_index`), une requête par durée ou distance, trois à la fois, en cache sans expiration (`efforts:{id}`). Vélo (et course avec capteur) : puissance sur 1 s, 5 s, 15 s, 30 s, 1, 5, 10, 20 min, 1 h ; course : 400 m, 1 km, 5 km, 10 km, semi ; natation : 100, 200, 400, 1 000, 1 500 m (flux `velocity_smooth`, à confirmer en réel), limités à la longueur de la séance. W/kg avec `icu_weight` de l'activité. Toucher un effort le montre sur les graphiques. La courbe de l'activité comparée aux 42 jours attend toujours des exemples réels. Chronologie : curseur mis à jour une fois par image (textes seuls), traits coupés aux pauses (saut de plus de 15 s dans le temps), altitude dessinée en une aire par morceau. |
| D-32 | 26/11/2026 | LA, première partie : E-03 en onglets (Résumé, Graphiques, Zones, Intervalles ; onglet dans l'adresse `?onglet=`, panneaux masqués plutôt que recréés). Flux demandés seulement à l'ouverture de Graphiques, uniquement parmi ceux annoncés par `stream_types` (`GET /activity/{id}/streams.json?types=...`), gardés en cache sans expiration (`flux:{id}`). Unités des flux relevées sur le forum, à confirmer en recette réelle : time s, distance m, altitude m, velocity_smooth m/s, watts W, heartrate bpm, cadence /min. Réduction des points : minimum et maximum par tranche d'un pixel (`reduirePoints`, garde les sprints et les trous). Traits à la couleur du sport, bandes des intervalles de travail en gris ; puissance depuis 0, autres courbes resserrées sur leurs valeurs. Intensité affichée en % qu'Intervals.icu la donne en fraction ou en pourcentage (à confirmer en réel). Ligne de moyenne des intervalles pondérée par la durée. Noms et bornes des zones lus dans les réglages par sport. `schema_version` du cache passe à 6. Nouveaux fichiers : `logique/analyse.js`, `ui/analyse.js`. |
| D-30 | 26/11/2026 | Séances virtuelles (MyWhoosh, Zwift : types `VirtualRide`, `VirtualRun`...) : la carte a d'abord été masquée comme sur Intervals.icu, puis ce choix a été annulé le même jour à ma demande. La carte s'affiche avec les positions écrites par l'appli virtuelle (MyWhoosh place ses parcours au Moyen-Orient, même un parcours « Canada ») : le fichier ne permet pas de retrouver un autre lieu, l'appli ne déplace jamais un tracé. `schema_version` du cache passe à 5 (cache vidé une fois). |
| D-29 | 26/11/2026 | Corrige D-28 : l'écran Objectif garde le récapitulatif par discipline et transitions avec le total visé ; en lecture, les champs des objectifs de course sont masqués (ils montraient la même chose) et réapparaissent avec le crayon. La banque Mes séances n'est plus affichée sur l'écran Objectif et plan (elle est dans le Profil, E-10) ; on place ou crée une séance depuis une case de bloc. Accueil : la dernière activité montre une vraie petite carte (fond OpenStreetMap, Leaflet, sans interaction : le toucher ouvre l'activité) au lieu du tracé dessiné sur fond gris ; le fil des activités garde le tracé dessiné. |
| D-28 | 26/11/2026 | Objectif : seul le « Total visé » reste au-dessus des champs (le détail par discipline faisait doublon). Le bouton retour de l'écran Objectif et plan mène toujours à l'accueil. Accueil : aperçu du tracé GPS (F-71) sous la dernière activité (remplacé par une petite carte, D-29). Agenda (F-30, F-31, F-35) : toutes les vues ne listent que les jours qui ont du prévu ou du réalisé, du plus récent au plus ancien (jours à venir en haut, puis aujourd'hui, puis le passé) ; la vue mois garde sa grille, avec la liste des jours du mois dessous ; toucher un jour occupé descend jusqu'à lui, un jour vide propose « Programmer ce jour ». Nouvelle fonction pure `joursAffiches` (`logique/agenda.js`). |
| D-27 | 26/11/2026 | Intervals.icu reste en fond : l'interface n'en parle plus (sauf Réglages, écran de bienvenue et commentaires du code) ; messages M-05 à M-08 reformulés. Mes séances (F-88) : supprimer une séance encore utilisée dans un bloc la retire seulement de la liste (étiquette `retiree`), elle reste dans les blocs et le plan ; elle est effacée de la bibliothèque dès qu'aucun bloc ne l'utilise plus (nettoyage après chaque écriture de la préparation). Modifier une séance ouverte depuis une case de bloc (`#/seance-type/{id}?bloc=N&n=K`) demande où appliquer la modification : juste cette case, tout le bloc, ou toute la préparation ; pour une case ou un bloc, une variante visible est créée dans Mes séances, titre numéroté s'il existe déjà (« Seuil (2) », « Seuil (3) »). Mode lecture sur tous les formulaires qui s'enregistrent (séance, séance de Mes séances, bilan, ressenti, objectif, progression, bloc, séance d'un bloc, montre) : après un enregistrement l'écran reste affiché, champs figés et boutons masqués, avec un crayon ; le crayon ouvre la modification (Enregistrer les modifications, actif seulement après un changement, Supprimer et les autres actions, Annuler). Une séance créée depuis une case de bloc ramène toujours à la grille. Grille des blocs sans ascenseur propre : la page défile d'un seul tenant, ligne des jours collée en haut. |
| D-26 | 26/11/2026 | Mise en ligne sur GitHub Pages (dépôt public `quentinmonnier04/appli-triathlon`, branche `main`). Accueil : l'objectif passe en haut de la page ; le bouton « Programmer une séance » du bloc Repos est retiré (le + de la barre suffit) ; chaque widget ouvre sa page (bloc Repos et tuile Semaine : agenda de la semaine ; tuile Mois : agenda du mois ; Forme : historique). Agenda : plus de bouton « Programmer » sous chaque jour de la vue semaine (le bouton « Programmer ce jour » de la vue mois reste). Champs date et heure adaptés à la largeur de l'écran sur iPhone. Nouvelle fonction F-26 : historique de la forme (E-11, `ui/forme.js`), mêmes données wellness que F-23 (`ctl`, `atl`), mis en cache par période ; graphiques sans couleur de sport (design E), bandes du TSB aux teintes de la jauge. |
| D-25 | 24/11/2026 | Banque Mes séances rangée par sport puis par type de séance (choix de l'utilisateur). Types : liste fixe par sport (Course : Endurance, Seuil, Fractionné, Sortie longue, Récupération, Enchaînement ; Vélo : idem avec PMA à la place de Fractionné ; Natation : Technique, Endurance, Seuil, Vitesse ; Renfo : Gainage, Force ; Autre : Autre) plus des types libres (30 caractères). Le type est rangé dans une étiquette de la séance de bibliothèque : `type-<code>` pour un type fixe, `type-<texte>` pour un type libre ; relu sans casse ni accents. Choisi dans l'éditeur (boutons + champ libre, pas pour le repos). Pas de séances toutes faites proposées par l'appli. Écran E-10 : filtre par sport, une carte par sport, un groupe par type, « Sans type » à la fin. Nouveau fichier : `logique/types-seance.js`. |

---

## 11. État d'avancement

| Lot | Statut |
|---|---|
| L0 | Validé le 22/11/2026 (connexion réelle à Intervals.icu OK) ; installation sur téléphone à faire après la mise en ligne |
| L1 | Validé le 23/11/2026 |
| L2 | Validé le 23/11/2026 |
| L3 | Validé le 23/11/2026 |
| L4 | Validé le 23/11/2026 |
| L5 | Validé le 23/11/2026 (seuils, zones et totaux conformes à Intervals.icu) |
| L6 | Validé le 23/11/2026 (conversions conformes à Intervals.icu) |
| L7 | Validé le 23/11/2026 |
| L8 | Validé en réel le 24/11/2026 pour la semaine type unique ; évolution blocs, Mes séances et objectifs de course (F-88, F-89) codée, recette PC faite (Intervals.icu simulé) ; plan par blocs réglé à la main (D-59) codé, recette PC faite le 21/12/2026 (Intervals.icu simulé) ; test réel à faire |

**Ancien code v1.0** : supprimé (commit « Suppression du code v1.0 »), récupérable dans l'historique git.

| LA | Codé (F-100 à F-106 ; histogramme d'allure exclu, D-37) ; recette PC faite le 27/11/2026 (Intervals.icu simulé) ; test réel à faire |
| LC1 | Validé le 27/11/2026 |
| LC2 | Validé le 27/11/2026 ; pièce partagée (F-133) codée, recette PC faite le 21/12/2026 (Intervals.icu simulé), test réel à faire |
| LC3 | Validé le 27/11/2026 |
| LP | Codé (F-110 à F-116, sauf F-113 et F-116 abandonnées ; records de tous les temps en tableaux, sans graphiques des courbes ni comparaison de périodes, D-35, D-38) ; recette PC faite le 27/11/2026 (Intervals.icu simulé) ; test réel à faire |
| LCO | Codé (F-140 à F-146) ; recette PC faite le 01/12/2026 (Intervals.icu simulé : écran Coach, envoi d'une séance dans le calendrier de l'athlète avec l'étiquette coach-, écran Entraîneur, carte de l'accueil) ; test réel à faire avec le compte de mon père |
| LD | Codé (F-150 à F-159, F-166, F-167) ; recette PC faite le 21/12/2026 (données simulées) ; test réel à faire avec mon emploi du temps de Nantes et mon Google Agenda |
| LS | Codé (F-170 à F-175) ; recette PC faite le 29/12/2026 (Intervals.icu et athlètes simulés) ; test réel à faire |

**Mise en ligne :** faite le 26/11/2026 sur GitHub Pages (https://quentinmonnier04.github.io/appli-triathlon/).

**Prochaine étape :** tester en réel les blocs et les objectifs de course (migration de ma semaine type, `time_target` de la course).

## Avancement affiché dans le bureau des agents

Tiens `avancement.json` à jour : quand une étape commence ou se termine, change son `etat` (`a_faire`, `en_cours`, `faite`) et `majLe`, dans le même commit que le travail.
