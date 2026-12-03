# Montée en charge du bloc et titres dans la grille (D-54)

## Pourquoi
Quand je prépare mon plan, je veux voir d'un coup d'œil comment le bloc monte en charge semaine par semaine et
combien de temps je passe dans chaque zone, et lire le titre des séances que je place dans la grille.

## Décidé avec moi (03/12/2026)
- « Temps de maintien » = temps passé dans chaque zone, semaine par semaine.
- Semaines montrées : celles du bloc ouvert (hausses et coupure), pas tout le plan.

## Approche retenue
Sous la grille du bloc, une carte « Montée en charge » : barres empilées par zone (Z1 à Z5, sans zone) pour chaque
semaine du bloc, courbe du volume avec la durée et le % de chaque semaine, puis un tableau du temps par zone.
Calcul : semaines du plan déjà généré (même surcharge que l'aperçu), temps par zone tiré des étapes des séances
(répétitions dépliées, étapes en distance converties avec l'allure seuil). Sans objectif : la semaine de la grille seule.
Alternatives écartées : une courbe par zone (illisible sur téléphone avec 6 courbes), tout le plan (je l'ai écarté).

Grille : titre de la séance dans chaque case (coupé à la hauteur de la case) et liste « Séances de la semaine » sous la
grille (jour, heure, titre complet, durée), chaque ligne ouvre la séance.

## Non modifié
Calcul du plan, aperçu, envoi au calendrier.
