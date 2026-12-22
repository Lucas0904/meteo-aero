# Météo aéro

METAR, TAF et SIGMET dessinés sur une carte et en coupe verticale, avec un curseur de temps de −6 h à +24 h.
Site : https://lucas0904.github.io/meteo-aero/ (une fois l'étape 1 faite). Pas de compte, pas de clé.

![Coupe verticale](captures/ordinateur-6-coupe.png)

## Mettre le site en ligne

### 1. Autoriser la publication (une seule fois)
1. Ouvre https://github.com/Lucas0904/meteo-aero/settings/pages. Si GitHub demande de te connecter, connecte-toi : la page s'ouvre ensuite.
2. La page s'appelle **GitHub Pages**. Descends jusqu'au titre **Build and deployment**.
3. Sous **Source**, clique sur le menu déroulant (il affiche **Deploy from a branch**).
4. Choisis **GitHub Actions**. Il n'y a pas de bouton pour enregistrer : le choix est pris tout de suite.

### 2. Lancer la première publication
1. Ouvre https://github.com/Lucas0904/meteo-aero/actions/workflows/publier.yml.
2. Si un bouton vert parle d'activer les workflows, clique dessus.
3. À droite, au-dessus de la liste, clique sur **Run workflow**. Un petit cadre s'ouvre, avec **Branch: main**.
4. Clique sur le bouton vert **Run workflow** de ce cadre.
5. Attends quelques secondes et recharge la page : une ligne **Publier** apparaît, avec un rond jaune qui tourne.
6. Le rond devient une coche verte quand c'est fini. S'il devient une croix rouge, clique sur la ligne : l'étape en rouge dit ce qui a échoué.
7. Ouvre https://lucas0904.github.io/meteo-aero/.

Ensuite tout est automatique : les données sont reprises et le site republié toutes les 10 minutes environ (GitHub peut retarder une tâche programmée). Chaque commit sur `main` republie aussi le site.

### 3. L'installer sur le téléphone
- **iPhone** : ouvre le site dans Safari, touche le bouton de partage (carré avec une flèche vers le haut), puis **Sur l'écran d'accueil**, puis **Ajouter**.
- **Android** : ouvre le site dans Chrome, touche les trois points en haut à droite, puis **Ajouter à l'écran d'accueil** ou **Installer l'application**.

Ce dépôt est public : le code et les captures sont visibles par tout le monde. Rien de personnel ne doit y être ajouté.

## Ce que montre l'appli

| Écran | Contenu |
|---|---|
| Carte | Pastilles par catégorie (visibilité et plafond) ; de près, un disque par terrain avec son ciel. Anneau tireté : catégorie d'un BECMG, TEMPO ou PROB en cours. SIGMET : zones violettes, tiretées au-dessus du FL195 |
| Terrain | Le METAR ou le TAF dessiné, puis la coupe dans le temps. METAR et TAF bruts par bouton |
| Coupe | De 2 terrains à autant que voulu : relief, nuages, précipitations, brume, vent, isotherme 0 °C |
| Décoder | METAR, SPECI ou TAF collé à la main |
| Sources | Origine et âge de chaque donnée |

Étiquettes : `OBS` observé, `PREV` prévu, `SAT` satellite, `MODÈLE` modèle numérique, `PÉRIMÉ`, `INDISPO`, `QUOTA`, `NON LU` (groupe non reconnu).

## Sources

| Donnée | Source | Chemin | Rythme |
|---|---|---|---|
| METAR, TAF, SIGMET | https://aviationweather.gov/data/api/ | GitHub Actions, puis `donnees/*.json` | 10 min |
| Nuages entre les terrains | https://view.eumetsat.int/ (`msg_fes:clm`, `msg_fes:cth`) | directement par le navigateur | 15 min, environ 20 à 30 min de retard |
| Isotherme, vent et nuages prévus en altitude | https://open-meteo.com/ | directement par le navigateur | 1 h |
| Relief | https://registry.opendata.aws/terrain-tiles/ | tuiles réduites dans `site/fixe/relief`, le reste en direct | fixe |
| Terrains | https://ourairports.com/data/ | `site/fixe/terrains.json` | fixe |
| Fond de carte | https://www.naturalearthdata.com/ | `site/fixe/fond.json` | fixe |

Pluie en direct : la couche est prête (`site/js/radar.js`) et reste cachée tant que `donnees/radar.json` n'existe pas.

TEMSI : lien vers SOFIA-Briefing dans la barre du bas. Le service AEROWEB de Météo-France est une piste ; ses conditions interdisent l'extraction répétée sans accord écrit, rien n'est branché dessus.

## Méthodes et limites

- **Nuages** : base à la hauteur du groupe, au-dessus de l'altitude du terrain. Un METAR ne donne pas le sommet : l'épaisseur dessinée est fixe et ne veut rien dire, sauf si une étiquette `SAT TOP` l'accompagne. FEW, SCT, BKN et OVC changent la part de ciel couverte. La position de chaque nuage dans la couche est arbitraire.
- **Échelle verticale** resserrée vers le haut. Au-dessus de 12 000 ft, tout est ramené en haut de l'image.
- **Coupe** : un METAR est dessiné jusqu'à 8 NM autour de son terrain, un peu plus sur les routes longues pour rester lisible.
- **Satellite** : il voit seulement le sommet le plus haut, avec un pas d'environ 1 000 ft et une maille de quelques kilomètres. Entre les terrains, la base est celle du METAR le plus proche (moins de 45 NM). Si le sommet est plus de 6 000 ft au-dessus de cette base, une couche haute séparée est dessinée, sans base. En cas de désaccord avec un METAR, les deux restent affichés. Pas de satellite dans le futur.
- **TAF** : pendant un BECMG, l'état de départ et l'état d'arrivée sont dessinés ensemble et la catégorie est la plus basse des deux. TEMPO et PROB sont en transparent, base tiretée.
- **Relief** : maximum par maille d'environ 400 m, codé sur 8 bits (erreur de quelques dizaines de pieds en plaine, environ 100 ft en haute montagne). Pour le dessin seulement, jamais pour une marge de survol.
- **Âges** : METAR périmé après 75 min ; TAF selon sa validité.
- **Open-Meteo** : usage gratuit non commercial, limité par jour et par adresse IP ; au-delà, `QUOTA`.
- **EUMETSAT** : service public sans clé ; les conditions pour un usage commercial ou en temps réel sont à vérifier avant toute commercialisation.
- **Position** : demandée au toucher du bouton, utilisée sur l'appareil, jamais envoyée ni enregistrée.
- **Hors ligne** : dernière copie gardée, avec son âge.
- **Carte graphique** : les nuages sont calculés en WebGL2 ; sans WebGL2, une version plus simple est dessinée.

## Travailler sur le code

Il n'y a rien à compiler ni à installer, à part Node 22 pour les tests et les données.

```
npm test          # décodeur, TAF, scènes
npm run donnees   # récupère les données dans site/donnees
npm run servir    # http://localhost:8080
```

- `?demo=1` : toutes les données sont fabriquées. `?demo=modele` : seul le modèle l'est. Un bandeau jaune le dit en permanence.
- `scripts/construire-fond.py` et `scripts/construire-relief.py` refont les fichiers fixes.
- GitHub arrête les tâches programmées d'un dépôt public après 60 jours sans commit. Le workflow fait un commit vide tous les 45 jours s'il n'y en a pas eu d'autre.
