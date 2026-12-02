# Convertir un fichier draw.io en projet Mapline

`drawio-to-mapline.mjs` transforme un diagramme draw.io en fichier `.mapline`, sans passer par l'app. Il suffit de Node.js 20 ou plus récent, sans rien installer d'autre.

```bash
node scripts/drawio-to-mapline.mjs mon-diagramme.drawio
```

Le fichier `mon-diagramme.mapline` est écrit à côté du fichier d'origine. Ouvrez-le ensuite dans Mapline avec **Ouvrir un projet…**.

## Options

| Option | Effet |
| --- | --- |
| `--as flow` | Chaque page draw.io devient un **Flow** (par défaut). |
| `--as sitemap` | Chaque page devient une **Arborescence**. |
| `--as both` | Chaque page donne un Flow **et** une Arborescence. |
| `-o fichier.mapline` | Choisit le fichier de sortie. |
| `--no-colors` | N'importe pas les couleurs de draw.io (fond, bordure, texte, flèches). |

Fichiers lus : `.drawio`, `.xml` (export draw.io, compressé ou non) et `.drawio.svg`. Les `.drawio.png` ne sont pas lus : exportez-les d'abord en `.drawio`.

## Ce qui est converti

**Vers un Flow**

- Chaque forme devient une carte, placée sur la grille du Flow à peu près là où elle est dans draw.io (colonnes et lignes déduites des positions). Si deux formes tombent dans la même case, une colonne est ajoutée.
- Losange (ou « Decision ») → carte **Choix**.
- Ellipse, « Terminator » ou rectangle très arrondi → **Début** s'il n'a que des flèches sortantes, **Fin** s'il n'a que des flèches entrantes. Une forme dont le texte est « Début », « Start », « Fin » ou « End » le devient aussi.
- Toutes les autres formes → carte **Activité**.
- Les flèches gardent leur texte (y compris les étiquettes posées sur la flèche), le pointillé, la couleur et le côté de départ ou d'arrivée quand il a été fixé dans draw.io. Une flèche posée au bord d'une forme sans y être accrochée est rattachée à cette forme.
- Les couleurs de fond, de bordure et de texte des formes sont reprises (sauf `--no-colors`).

**Vers une Arborescence**

- Chaque ligne va de l'écran parent vers l'écran enfant, dans le sens où elle a été tracée dans draw.io.
- Les formes sans aucune ligne deviennent des **écrans globaux**.
- Un écran relié à deux parents reste sous le premier.
- Tous les écrans sont au statut « À créer ».

## Ce qui est laissé de côté

Le script affiche ce qu'il a ignoré pour chaque page :

- les textes seuls (légendes, titres) et les conteneurs (couloirs, groupes) qui ne sont reliés à rien ;
- les flèches dont un bout n'est sur aucune forme ;
- les images, les tailles et les polices des formes, la mise en forme du texte (gras, listes : seul le texte est gardé).

Les pages sans aucune forme sont ignorées. Chaque page restante devient un document du projet, nommé comme la page.

## Tests

```bash
npx vitest run scripts/
```

Les tests vérifient aussi que le fichier produit est relu à l'identique par l'app.
