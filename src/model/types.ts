// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

export type Id = string;

/** A phase groups consecutive steps; `span` is how many steps it covers. */
export interface Phase {
  id: Id;
  title: string;
  span: number;
}

/**
 * A step is a column group. Each slot is one column of activities, so a step
 * with several slots holds activities side by side.
 */
export interface Step {
  id: Id;
  title: string;
  slots: Id[];
}

export interface Persona {
  id: Id;
  name: string;
  role: string;
  /** Index into PERSONA_PALETTE. */
  color: number;
  /** Shows the row of needs and frustrations under the persona's row. */
  showNeeds?: boolean;
  /** A piece of software or a system rather than a person: drawn in a rounded square. */
  system?: boolean;
}

/** What a persona needs and what frustrates them at a step: one item per line. */
export interface PersonaNeeds {
  needs?: string;
  pains?: string;
}

export interface Activity {
  id: Id;
  text: string;
  /** Free labels shown under the text, e.g. "irritant", "email". */
  tags?: string[];
  /** Longer comment, kept off the board (shown on demand). */
  note?: string;
  /** The note has been dealt with: listed apart in the comments panel. */
  noteResolved?: boolean;
  /** On an alternative card: the word shown above it ("or" when unset). */
  joiner?: string;
  /** A decision point rather than an activity, drawn like a flow's choice card. */
  kind?: 'choice';
}

export interface Scene {
  /** Image as a data URL, stored inside the project file. */
  img: string | null;
  text: string;
  /** Which part of the image the block shows; centred and unzoomed when unset. */
  view?: SceneView;
  /** 'contain' shows the whole image over a blurred copy of it; 'cover' (unset) fills the frame. */
  fit?: SceneFit;
}

export type SceneFit = 'cover' | 'contain';

/**
 * Shape shared by every image of a storyboard: all frames then have the same
 * size, whatever the width of their step. Unset: each frame is as wide as its
 * step and 150 px high, as before 1.8.
 */
export type SceneFormat = '16:9' | '4:3' | '1:1' | '3:4';

/** Framing of a scene's image inside its block. */
export interface SceneView {
  /** Horizontal focus, from 0 (left edge) to 100 (right edge). */
  x: number;
  /** Vertical focus, from 0 (top edge) to 100 (bottom edge). */
  y: number;
  /** Magnification on top of filling the block, from 1 to SCENE_MAX_ZOOM. */
  zoom: number;
}

export type LinkStyle = 'solid' | 'dashed' | 'dotted';

export interface Link {
  id: Id;
  from: Id;
  to: Id;
  label?: string;
  style?: LinkStyle;
  color?: string;
  /** The side of its card the arrow leaves by; chosen by the route when unset. */
  fromSide?: LinkSide;
  /** The side of its card the arrow enters by; chosen by the route when unset. */
  toSide?: LinkSide;
}

/** A labelled line drawn under a persona row, e.g. the line of visibility. */
export interface Divider {
  id: Id;
  /** The persona row it sits under, or DIVIDER_TOP for above the first one. */
  after: Id;
  label: string;
}

export type FontId = 'inter' | 'lora' | 'plex' | 'caveat';

export interface BoxStyle {
  bg?: string;
  bc?: string;
  color?: string;
  font?: FontId;
  size?: number;
  weight?: number;
  /** Flow cards: the line along the top edge; the border's, else the persona's colour, when unset. */
  top?: string;
}

/** The content of a mission map (one of a project's documents). */
export interface Blueprint {
  objective: string;
  phases: Phase[];
  steps: Step[];
  personas: Persona[];
  /**
   * Keyed by activityKey(personaId, slotId), or altKey(key, n) for the extra
   * cards sharing the cell (alternatives, e.g. several possible choices).
   */
  activities: Record<string, Activity>;
  /** Keyed by step id. */
  scenes: Record<Id, Scene>;
  links: Link[];
  dividers: Divider[];
  /** Chosen colour (index into TAG_COLORS) per lower-cased tag. */
  tagColors: Record<string, number>;
  /** Keyed by a box key, see BoxKey. */
  styles: Record<string, BoxStyle>;
  storyboard: boolean;
  /** Shape of the storyboard's images; see SceneFormat. */
  sceneFormat?: SceneFormat;
  /** Free text rows under the personas, in order. */
  textRows: TextRow[];
  /** Needs and frustrations, keyed by needsKey(personaId, stepId). */
  needs?: Record<string, PersonaNeeds>;
}

/** A free text row under the personas: a title, a description, and a text under each step. */
export interface TextRow {
  id: Id;
  /** The row's own title and description; the translated defaults when unset. */
  title?: string;
  text?: string;
  /** Keyed by step id. */
  cells: Record<Id, string>;
}

/** A mission map inside a project. */
export interface MissionMapDoc {
  id: Id;
  kind: 'mission-map';
  /** Shown on the document's tab; the translated default when empty. */
  name: string;
  map: Blueprint;
  /** On a target state: the map of the current state it is compared with. */
  baseline?: Id;
  /** On a former target state: the map it was compared with, to compare it again. */
  detachedFrom?: Id;
  /** On a copy: the map it was copied from, whose persona sheets its personas share. */
  origin?: Id;
}

/** How a sheet block shows its content. */
export type BlockView = 'list' | 'gauges' | 'tags' | 'text';

/** A line of a block: a bullet, a tag, or a gauge with its level. */
export interface SheetItem {
  id: Id;
  text: string;
  /** Gauges: 0 to 100. */
  level?: number;
}

/** A section of a persona sheet: goals, frustrations, motivations… */
export interface SheetBlock {
  id: Id;
  title: string;
  view: BlockView;
  /** Colour of the block's top edge and title. */
  accent: string;
  /** Lines, for the list, gauges and tags views. */
  items: SheetItem[];
  /** Free text, for the text view. */
  text: string;
  /** Where the block sits on the sheet's grid; laid out in order when missing. */
  place?: BlockPlace;
}

/**
 * A block's cell on the sheet grid: column and row of its top left corner,
 * and how many columns and rows it spans.
 */
export interface BlockPlace {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A labelled line of the identity column: age, place, situation… */
export interface SheetField {
  id: Id;
  label: string;
  value: string;
}

/** A persona sheet: an identity column and blocks. */
export interface PersonaSheet {
  name: string;
  role: string;
  /** Index into PERSONA_PALETTE. */
  color: number;
  /** Photo as a data URL, stored inside the project file. */
  photo: string | null;
  /** A piece of software or a system rather than a person (its map persona's while in sync). */
  system?: boolean;
  fields: SheetField[];
  quote: string;
  tags: string[];
  /** Chosen colour (index into the tag palette) per lower-cased tag. */
  tagColors?: Record<string, number>;
  blocks: SheetBlock[];
  /** Keyed 'identity' or 'block:<id>'. */
  styles: Record<string, BoxStyle>;
  /** The mission map persona this sheet describes. */
  link: { docId: Id; personaId: Id } | null;
  /** Keep the name, role and colour the same as the linked persona's. */
  sync: boolean;
}

export interface PersonaSheetDoc {
  id: Id;
  kind: 'persona';
  /** Unused for now: a sheet's tab shows its persona's name. */
  name: string;
  sheet: PersonaSheet;
}

/** A card of a flow: its start, its end, an activity or a choice. */
export type FlowNodeKind = 'start' | 'end' | 'activity' | 'choice';

/** A card placed on the flow's grid (column, row). */
export interface FlowNode {
  id: Id;
  kind: FlowNodeKind;
  col: number;
  row: number;
  text: string;
  /**
   * The mission map personas doing it, in the order picked: the first one's
   * colour tops the card. Files before 1.6 held a single `personaId`, read as
   * a list of one.
   */
  personaIds?: Id[];
  /** Labels under the text, as on mission map activities. */
  tags?: string[];
  /** Longer comment, kept off the card (shown on demand). */
  note?: string;
  /** The note has been dealt with: listed apart in the comments panel. */
  noteResolved?: boolean;
  /**
   * A mock-up of the screen behind the card (a frame exported from a design
   * tool), as a data URL stored in the project file.
   */
  img?: string;
  /** 'cover' fills the card's frame; unset shows the whole image. */
  imgFit?: SceneFit;
}

/** Shape of the frame every capture of a flow is shown in. */
export type FlowShotFormat = '16:9' | '4:3' | '1:1' | '3:4' | '9:16';

/** An arrow between two cards; choices label theirs ("Yes", "No"…). */
export interface FlowLink {
  id: Id;
  from: Id;
  to: Id;
  label?: string;
  style?: LinkStyle;
  color?: string;
  /** The side of its card the arrow leaves by; chosen by the route when unset. */
  fromSide?: LinkSide;
  /** The side of its card the arrow enters by; chosen by the route when unset. */
  toSide?: LinkSide;
}

export type LinkSide = 'top' | 'right' | 'bottom' | 'left';

/** The part of a mission map a flow details: a phase or a step (an activity in files from 1.3.0). */
export interface FlowSource {
  docId: Id;
  kind: 'phase' | 'step' | 'act';
  /** The phase's, step's or activity's id. */
  id: Id;
}

/** A flow: cards on a grid and the arrows between them. */
export interface Flow {
  nodes: FlowNode[];
  links: FlowLink[];
  /** Keyed 'node:<id>'. */
  styles: Record<string, BoxStyle>;
  /** Chosen colour (index into the tag palette) per lower-cased tag. */
  tagColors?: Record<string, number>;
  /** The map phase, step or activity this flow details. */
  source?: FlowSource;
  /** The first persona the flow is for: cards without a persona of their own take its colour. */
  personaId?: Id;
  /** The other personas it is for, in order. Apart from the first, so that earlier versions still read that one. */
  otherPersonaIds?: Id[];
  /** Free text above the cards (the flow's goals, say), and its title; the translated default when unset. */
  brief?: string;
  briefTitle?: string;
  /** Shape of the cards' captures; FLOW_SHOT_FORMAT when unset. */
  shotFormat?: FlowShotFormat;
  /** The captures are kept but not drawn on the cards (a small button still opens each). */
  hideShots?: boolean;
}

export interface FlowDoc {
  id: Id;
  kind: 'flow';
  /** Shown on the document's tab; the translated default when empty. */
  name: string;
  flow: Flow;
  /** On a target state: the flow of the current state it is compared with. */
  baseline?: Id;
  /** On a former target state: the flow it was compared with, to compare it again. */
  detachedFrom?: Id;
}

/** Where a screen stands for the estimate: it exists, is to be made, or to be redone. */
export type ScreenStatus = 'existing' | 'new' | 'redo';

/** What opens over a screen without being a level of the tree: a modal, or a message. */
export type ScreenExtraKind = 'modal' | 'error' | 'success' | 'info';

/** A modal or a message of a screen. */
export interface ScreenExtra {
  id: Id;
  kind: ScreenExtraKind;
  name: string;
}

/** A link from a screen to a flow card (`node`) or a mission map step (`step`) of the project. */
export interface ScreenLink {
  kind: 'node' | 'step';
  /** The flow's or the map's document. */
  docId: Id;
  /** The card's or the step's id. */
  id: Id;
}

/** A screen of a sitemap and the screens under it. */
export interface Screen {
  id: Id;
  name: string;
  status: ScreenStatus;
  /** The screens reached from it, one level down. */
  children: Screen[];
  /** Mission map personas using it. Unset: those of the screen above it. */
  personaIds?: Id[];
  /** Flow cards and map steps it shows; optional. */
  links?: ScreenLink[];
  /** Its modals and messages, counted apart. */
  extras?: ScreenExtra[];
  /** A modal drawn as a box of the tree (it can open screens of its own); unset: a screen. */
  kind?: 'modal';
  /** What the screen should show: its expected content. */
  note?: string;
  /** The expected content for one persona, where it differs from `note`: by persona id. */
  noteBy?: Record<Id, string>;
  /** Other screens it can also be reached from: a second path, drawn dashed. */
  also?: Id[];
}

/** The screens of a product, by level of navigation. */
export interface Sitemap {
  /** Top level screens, each with its tree. */
  roots: Screen[];
  /** Screens reached from everywhere (account, sign in, legal notice): no children. */
  globals: Screen[];
  /** Presenting (and the HTML export) goes persona by persona, through these; unset: the whole sitemap. */
  presentAs?: Id[];
  /** A draft beside the sitemap (screens to add, things to change): never exported nor presented. */
  draft?: string;
}

export interface SitemapDoc {
  id: Id;
  kind: 'sitemap';
  /** Shown on the document's tab; the translated default when empty. */
  name: string;
  sitemap: Sitemap;
}

/** A persona on a persona links page: one of a mission map's personas, a sheet that has no map, or one of the page's own. */
export type PersonaRef = { kind: 'persona'; id: Id } | { kind: 'sheet'; id: Id } | { kind: 'local'; id: Id };

/** A persona of one persona links page only: no map, no sheet, its own colour. */
export interface LocalPersona {
  id: Id;
  name: string;
  role: string;
  /** #RRGGBB. */
  color: string;
  /** A piece of software or a system rather than a person. */
  system?: boolean;
}

/** A persona placed on the page: its card's top left corner, in pixels. */
export interface PersonaNode {
  id: Id;
  ref: PersonaRef;
  x: number;
  y: number;
}

/** A named rectangle grouping personas ("Clinic", "Family"); its personas move with it. */
export interface PersonaZone {
  id: Id;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Which way a relation goes: from → to, both ways, or no arrow. */
export type RelationDir = 'to' | 'both' | 'none';
export type RelationDash = 'solid' | 'dashed' | 'dotted' | 'dashdot';

/** A kind of relation ("Manages", "Tension"): its line, and the way a new one goes. */
export interface RelationType {
  id: Id;
  name: string;
  /** #RRGGBB. */
  color: string;
  dash: RelationDash;
  dir: RelationDir;
}

/** A link between two personas of the page (node ids). */
export interface Relation {
  id: Id;
  from: Id;
  to: Id;
  /** A RelationType id. */
  type: Id;
  dir: RelationDir;
  label?: string;
  /** 1 (weak) to 3 (strong); 2 when unset. */
  strength?: 1 | 2 | 3;
}

/** The personas of a project and how they relate to one another. */
export interface PersonaLinks {
  nodes: PersonaNode[];
  zones: PersonaZone[];
  relations: Relation[];
  types: RelationType[];
  /** Personas of this page only (`{ kind: 'local' }` refs), with no sheet. */
  locals?: LocalPersona[];
}

export interface PersonaLinksDoc {
  id: Id;
  kind: 'persona-links';
  /** Shown on the document's tab; the translated default when empty. */
  name: string;
  links: PersonaLinks;
}

/** A document of a project. */
export type ProjectDoc = MissionMapDoc | PersonaSheetDoc | FlowDoc | SitemapDoc | PersonaLinksDoc;
export type DocKind = ProjectDoc['kind'];

/** What a .mapline file holds: a titled set of documents. */
export interface Project {
  version: 2;
  title: string;
  docs: ProjectDoc[];
  /** Colours taken off the "used colours" shortcuts (#RRGGBB); what they colour keeps them. */
  hiddenColors?: string[];
}

export type BoxKind = 'obj' | 'phase' | 'step' | 'scene' | 'persona' | 'act' | 'info' | 'identity' | 'block' | 'node';

/** 'obj' or '<kind>:<id>' — identifies any styleable box. */
export type BoxKey = string;
