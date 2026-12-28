// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import type { Lang } from '../i18n';

/** A text in both languages of the app. */
type Text = Record<Lang, string>;

export interface WhatsNewItem {
  title: Text;
  text: Text;
}

export interface ReleaseNotes {
  /** The version these notes come with, as in package.json. */
  version: string;
  /** One line for the banner. */
  summary: Text;
  items: WhatsNewItem[];
}

/**
 * What each version brings, newest first, shown once after an update (see
 * lib/whatsNew.ts). Written with each version bump, in French and English;
 * a version without new features can be left out.
 */
export const RELEASE_NOTES: ReleaseNotes[] = [
  {
    version: '1.16.0',
    summary: {
      fr: 'Suivre un persona sur la map, une présentation HTML dynamique refaite, et les logiciels distingués des personnes.',
      en: 'Follow a persona on the map, a redesigned dynamic HTML presentation, and software told apart from people.',
    },
    items: [
      {
        title: { fr: 'Voir comme un persona sur la map', en: 'View the map as a persona' },
        text: {
          fr: 'Menu « Voir comme » ou l’œil au survol d’un persona : les autres lignes sont grisées ou masquées, les relais gardés, les étapes sans lui repliées. La présentation et les exports suivent ce choix.',
          en: '“View as” menu or the eye when hovering a persona: the other rows are greyed out or hidden, handovers kept, steps without them folded. Presentation and exports follow this choice.',
        },
      },
      {
        title: { fr: 'Présentation HTML dynamique', en: 'Dynamic HTML presentation' },
        text: {
          fr: 'Nouvel accueil (avec qui partir, ou la map, un flow, une arborescence), recherche, reprise là où l’on en était, irritants et besoins à afficher ou masquer. Seuls les personas des onglets exportés partent dans le fichier.',
          en: 'New home screen (who to go with, or the map, a flow, a sitemap), search, resume where you left off, pain points and needs to show or hide. Only the personas of the exported tabs go into the file.',
        },
      },
      {
        title: { fr: 'Logiciels et systèmes', en: 'Software and systems' },
        text: {
          fr: 'Menu « Type de persona » : un logiciel ou un système a un avatar en carré arrondi, une personne garde le rond.',
          en: '“Persona type” menu: software or a system gets a rounded-square avatar, a person keeps the circle.',
        },
      },
    ],
  },
  {
    version: '1.15.1',
    summary: {
      fr: 'Présentation HTML dynamique : on zoome sur les écrans, et on choisit les réponses d’un flow avec ↑ ↓.',
      en: 'Dynamic HTML presentation: zoom in on the screens, and pick a flow’s answers with ↑ ↓.',
    },
    items: [
      {
        title: { fr: 'Zoom sur les écrans', en: 'Zoom in on screens' },
        text: {
          fr: 'Molette, pincement ou + / − à chaque étape, 0 pour recadrer. Un clic sur une capture l’affiche en plein écran.',
          en: 'Wheel, pinch or + / − at every step, 0 to frame it again. Click a capture to see it full screen.',
        },
      },
      {
        title: { fr: 'Choix d’un flow', en: 'Choices in a flow' },
        text: {
          fr: '↑ ↓ passent d’une réponse à l’autre et → la suit. Les étiquettes Oui / Non se cliquent aussi, comme les cartes.',
          en: '↑ ↓ move from one answer to another and → follows it. The Yes / No labels can be clicked too, like the cards.',
        },
      },
    ],
  },
  {
    version: '1.15.0',
    summary: {
      fr: 'Une présentation HTML dynamique qui suit un persona, des choix en losange et plusieurs personas par flow.',
      en: 'A dynamic HTML presentation that follows a persona, diamond choices and several personas per flow.',
    },
    items: [
      {
        title: { fr: 'Présentation HTML dynamique', en: 'Dynamic HTML presentation' },
        text: {
          fr: 'Exporter › Présentation HTML › Dynamique : on choisit le persona à suivre, et la présentation avance d’étape en étape à travers la map, les flows (avec leurs captures), l’arborescence et les fiches. Un seul fichier, sans connexion.',
          en: 'Export › HTML presentation › Dynamic: pick the persona to follow, and the presentation moves step by step through the map, the flows (with their captures), the sitemap and the sheets. One file, no connection needed.',
        },
      },
      {
        title: { fr: 'Flow', en: 'Flows' },
        text: {
          fr: 'Les choix sont des losanges, chaque branche porte sa réponse, et un flow peut être pour plusieurs personas. Les captures sont en 16:9 par défaut, et le PDF d’un flow les donne en grand, une page par capture.',
          en: 'Choices are diamonds, each branch carries its answer, and a flow can be for several personas. Captures are 16:9 by default, and a flow’s PDF shows them full size, a page each.',
        },
      },
      {
        title: { fr: 'Fiches', en: 'Sheets' },
        text: {
          fr: '« Reprendre de la map » ajoute les besoins et frustrations du persona, et une fiche indépendante peut être reliée à un persona après coup.',
          en: '“Bring from the map” adds the persona’s needs and frustrations, and a standalone sheet can be linked to a persona afterwards.',
        },
      },
    ],
  },
  {
    version: '1.14.0',
    summary: {
      fr: 'Glissez vos maquettes (des frames Figma, par exemple) dans un Flow pour le relire écran par écran.',
      en: 'Drop your mock-ups (Figma frames, say) into a flow to review it screen by screen.',
    },
    items: [
      {
        title: { fr: 'Captures dans le Flow', en: 'Captures in flows' },
        text: {
          fr: 'Glissez les images exportées sur le Flow, ou menu Écrans › Importer des écrans : chacune va sur la carte du même nom. Une image se colle aussi (Ctrl/⌘+V) sur une carte, et s’ouvre en grand d’un clic.',
          en: 'Drop the exported images on the flow, or Screens › Import screens: each goes on the card with the same name. You can also paste an image (Ctrl/⌘+V) on a card, and open it large with a click.',
        },
      },
      {
        title: { fr: 'Présentation', en: 'Presentation' },
        text: {
          fr: 'Colonne par colonne, les captures de la colonne s’affichent en grand à côté du Flow, dans l’app comme dans l’export HTML.',
          en: 'Column by column, the column’s captures show large beside the flow, in the app as in the HTML export.',
        },
      },
    ],
  },
  {
    version: '1.13.0',
    summary: {
      fr: 'Copier un onglet vers un autre projet, réordonner les onglets, et une arborescence plus légère à manier.',
      en: 'Copy a tab to another project, reorder tabs, and a sitemap that is lighter to handle.',
    },
    items: [
      {
        title: { fr: 'Copier un onglet', en: 'Copy a tab' },
        text: {
          fr: 'Clic droit sur un onglet (ou Ctrl/⌘+C, V, D) : copiez une map, une fiche, un flow… et collez-la dans ce projet ou un autre. Une map peut emporter les fiches de ses personas.',
          en: 'Right-click a tab (or Ctrl/⌘+C, V, D): copy a map, a sheet, a flow… and paste it in this project or another one. A map can bring its personas’ sheets along.',
        },
      },
      {
        title: { fr: 'Réordonner les onglets', en: 'Reorder tabs' },
        text: {
          fr: 'Glissez un onglet dans la barre, ou Alt+Maj+← →. La présentation et les exports suivent ce nouvel ordre.',
          en: 'Drag a tab along the bar, or press Alt+Shift+← →. The presentation and exports follow the new order.',
        },
      },
      {
        title: { fr: 'Arborescence', en: 'Sitemap' },
        text: {
          fr: 'Menus Écran, Voir comme et Filtrer allégés (Filtrer cherche aussi), tags toujours en bas des cartes, et les flèches « accès aussi » se survolent, se sélectionnent et se suppriment.',
          en: 'Lighter Screen, View as and Filter menus (Filter can search too), tags always at the bottom of cards, and “also reached from” arrows can be hovered, selected and deleted.',
        },
      },
    ],
  },
  {
    version: '1.12.0',
    summary: {
      fr: 'Présentation en HTML, besoins et frustrations sur la map, et une arborescence qui se lit persona par persona.',
      en: 'HTML presentation export, needs and frustrations on the map, and a sitemap you can read persona by persona.',
    },
    items: [
      {
        title: { fr: 'Présentation HTML', en: 'HTML presentation' },
        text: {
          fr: 'Exporter > Présentation HTML : tout le projet, ou certains onglets, dans un seul fichier qui se parcourt comme le mode présentation, sans l’app ni connexion.',
          en: 'Export > HTML presentation: the whole project, or some tabs, in a single file you browse like the presentation mode, without the app or a connection.',
        },
      },
      {
        title: { fr: 'Besoins et frustrations', en: 'Needs and frustrations' },
        text: {
          fr: 'Sur la map, le bouton sous l’avatar d’un persona ajoute une ligne Besoins · Frustrations, étape par étape.',
          en: 'On the map, the button under a persona’s avatar adds a Needs · Frustrations row, step by step.',
        },
      },
      {
        title: { fr: 'Arborescence', en: 'Sitemap' },
        text: {
          fr: '« Voir comme » un persona, contenu attendu (commun ou par persona), boîtes modales, accès depuis un 2e écran, copier-coller, présentation par branche et un brouillon dans le panneau de droite.',
          en: '“View as” a persona, expected content (shared or per persona), modal boxes, access from a second screen, copy and paste, presentation by branch and a draft in the right panel.',
        },
      },
      {
        title: { fr: 'Flow et Liens personas', en: 'Flow and Persona links' },
        text: {
          fr: 'Les boîtes Début / Fin du Flow prennent la couleur de votre choix. Liens personas accepte des personas sans fiche, avec leur couleur.',
          en: 'Flow Start / End boxes take the colour you choose. Persona links accepts personas without a sheet, with their own colour.',
        },
      },
    ],
  },
  {
    version: '1.11.0',
    summary: {
      fr: 'Liens personas : un nouveau type de document pour montrer qui encadre, sollicite ou influence qui.',
      en: 'Persona links: a new document type to show who manages, asks or influences whom.',
    },
    items: [
      {
        title: { fr: 'Liens personas', en: 'Persona links' },
        text: {
          fr: 'Nouveau type de document (bouton « Ajouter »). Reliez vos personas par des liens. Vues Réseau et Cercles.',
          en: 'New document type (“Add” button). Connect your personas with typed links. Network and Circles views.',
        },
      },
      {
        title: { fr: 'Retrouver les nouveautés', en: 'Find what’s new again' },
        text: {
          fr: 'Après chaque mise à jour, ce bandeau présente ce qui a changé. Il reste accessible dans le menu « ? ».',
          en: 'After each update, this banner shows what changed. It stays available in the “?” menu.',
        },
      },
    ],
  },
  {
    version: '1.10.0',
    summary: {
      fr: 'Ajuster à l’écran, menu « Ajouter », fichiers récents sur l’accueil et une barre du haut plus compacte.',
      en: 'Fit to window, an “Add” menu, recent files on the start screen and a more compact top bar.',
    },
    items: [
      {
        title: { fr: 'Ajuster à l’écran', en: 'Fit to window' },
        text: {
          fr: 'Le bouton à côté du zoom (ou Ctrl+1) montre tout le document d’un coup.',
          en: 'The button next to the zoom (or Ctrl+1) shows the whole document at once.',
        },
      },
      {
        title: { fr: 'Menu « Ajouter » et fichiers récents', en: '“Add” menu and recent files' },
        text: {
          fr: 'Un seul menu pour ajouter une map, un flow, une fiche ou une arborescence. L’accueil liste les derniers fichiers ouverts.',
          en: 'One menu to add a map, a flow, a sheet or a sitemap. The start screen lists the files you opened last.',
        },
      },
      {
        title: { fr: 'Une interface plus calme', en: 'A calmer interface' },
        text: {
          fr: 'La barre du haut tient sur une ligne, les croix de suppression n’apparaissent qu’au survol et les noms de phase restent lisibles.',
          en: 'The top bar fits on one line, delete crosses only show on hover and phase names stay readable.',
        },
      },
    ],
  },
];

/** Compares two versions such as "1.10.0" and "1.9.2", number by number. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/**
 * The notes of the versions after `from` up to `to`, newest first. With no
 * `from` (the version before is not known), only those of `to`.
 */
export function notesBetween(from: string | null, to: string, notes: ReleaseNotes[] = RELEASE_NOTES): ReleaseNotes[] {
  return notes
    .filter((n) => compareVersions(n.version, to) <= 0 && (from === null ? compareVersions(n.version, to) === 0 : compareVersions(n.version, from) > 0))
    .sort((a, b) => compareVersions(b.version, a.version));
}

/** The notes of the newest version up to `current`, for the help menu. */
export function latestNotes(current: string, notes: ReleaseNotes[] = RELEASE_NOTES): ReleaseNotes | undefined {
  return notes.filter((n) => compareVersions(n.version, current) <= 0).sort((a, b) => compareVersions(b.version, a.version))[0];
}
