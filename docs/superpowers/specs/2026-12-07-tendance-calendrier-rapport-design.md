# Tendance « poids réel », calendrier de régularité, rapport du mois — conception

## Intention
L'utilisateur a choisi trois fonctions parmi les idées proposées (2, 6, 7) et demande en parallèle une itération sur tous les écrans (logique + présentation ; voir le plan d'itération issu de l'audit). Ces trois fonctions doivent rendre le suivi plus **encourageant** (moins d'angoisse face aux variations quotidiennes), plus **régulier** (voir ses jours pesés) et plus **gratifiant** (un récap mensuel à garder / partager).

## Objectifs
1. **Tendance « poids réel »** : une valeur lissée qui gomme les variations d'eau/sel, affichée à côté du poids du jour, utilisée par la courbe et pour estimer la date d'atteinte de l'objectif.
2. **Calendrier de régularité** : vue mois des jours pesés, jours prévus (rythme de pesée) manqués, photos, avec navigation entre mois.
3. **Rapport du mois** : une carte récap du mois (kilos et tendance, cm, régularité, badges, avant/après photo) consultable dans l'app et partageable en image.

## Non-objectifs
- Pas de nouvelle table Supabase, pas de calcul côté serveur.
- Pas de conseils médicaux ni de calories.

## Anti-objectifs
- Une tendance qui « ment » (masque une vraie reprise) ou des dates d'objectif fantaisistes avec trop peu de données.
- Un calendrier surchargé de couleurs ; un rapport qui exige des photos pour exister.

## Décisions
### Tendance
- **Méthode** : moyenne mobile exponentielle pondérée par le temps (façon « Hacker's Diet » / Happy Scale) : `trend_i = trend_{i-1} + (1 − e^(−Δjours/τ)) · (poids_i − trend_{i-1})`, τ = 7 jours ; initialisée au premier poids **du défi en cours**. Les jours sans pesée ne sont pas inventés.
- **Affichage** : sur l'accueil, sous le poids du jour : « Tendance 79,4 kg · −0,3 kg/sem. » (rythme = pente de la tendance sur 14 jours, moindres carrés) ; la courbe du graphique montre la tendance en trait plein orange et les pesées brutes en petits points discrets.
- **Date estimée d'objectif** : à partir de la pente de tendance si ≥ 5 pesées sur ≥ 10 jours et pente dans le bon sens ; sinon « Encore quelques pesées pour estimer ». Remplace le calcul actuel `projection.js` partout (une seule source).
- Tout est calculé sur les pesées **depuis `challengeStartDate`**.

### Calendrier
- Emplacement : onglet **Journal**, en tête, repliable (vue mois) au-dessus de la liste.
- Cases : jour pesé = pastille orange pleine ; jour prévu non pesé (passé) = anneau gris ; jour avec photo = petit point blanc ; aujourd'hui = contour ; jours hors défi = atténués. Toucher un jour pesé fait défiler la liste jusqu'à cette pesée ; toucher un jour vide propose « Ajouter une pesée ce jour-là ».
- En-tête : « Décembre 2026 · 12/14 jours prévus » (taux de régularité selon le rythme de pesée), flèches mois précédent/suivant (bornées au défi en cours… et au mois courant).

### Rapport du mois
- Emplacement : onglet **Progrès**, carte « Rapport de novembre » (mois écoulé mis en avant les 7 premiers jours du mois suivant, sinon mois en cours « en cours ») + sélecteur de mois.
- Contenu : tendance début → fin du mois (et poids brut min/max), rythme moyen, cm gagnés/perdus par zone si relevés, régularité (jours pesés / prévus, meilleure série), badges obtenus dans le mois, avant/après photo du mois (première vs dernière photo du mois) si ≥ 2 photos.
- **Partager** : image 1080×1350 composée sur canvas (même mécanique que le partage avant/après : `shareOrDownload`, repli iOS au 2ᵉ toucher), sans photo si l'utilisateur décoche « Inclure les photos » (défaut : décoché, la vie privée d'abord).

## Approches considérées
- **Calcul pur côté client + intégration dans les écrans existants (retenue)** : cohérent avec l'architecture (utils purs testés), aucune migration.
- Nouvel onglet « Stats » dédié : ajouterait un 6ᵉ onglet → refusé (barre déjà à 5).
- Tendance par moyenne mobile 7 jours simple : plus simple mais décalée et sensible aux trous ; l'EMA pondérée par le temps gère les jours manqués.

## Laissé au constructeur
- Découpage des composants, rendu canvas exact du rapport, micro-copie secondaire ; respect du design actuel (noir, cartes gris iOS, titres gras, orange) et des contraintes (contraste ≥ 4.5:1, cibles ≥ 44 px, reduced motion, pas de hex en dur dans components/screens).
