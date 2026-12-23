// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

// The personas a sitemap can name: those of the project (its maps, its
// sheets that have no map), then those made on persona links pages, which
// have no sheet. A screen keeps their ids.

import { localInfos, projectPersonaInfos } from './personaLinks';
import { personaAccent } from './theme';
import { presentParts, type PresentPart } from './sitemap';
import type { Id, Project, Sitemap } from './types';

export interface SitemapPersona {
  id: Id;
  name: string;
  role: string;
  /** Its colour, #RRGGBB. */
  color: string;
  onColor: string;
  photo: string | null;
  /** Made on a persona links page: no sheet. */
  free: boolean;
  /** Software or a system rather than a person: a rounded square. */
  system: boolean;
}

export function sitemapPersonas(project: Project): SitemapPersona[] {
  const seen = new Set<Id>();
  const out: SitemapPersona[] = [];
  const infos = [...projectPersonaInfos(project), ...project.docs.flatMap((d) => (d.kind === 'persona-links' ? localInfos(d.links) : []))];
  for (const p of infos) {
    if (seen.has(p.ref.id)) continue;
    seen.add(p.ref.id);
    const accent = p.hex ? personaAccent(0, { bc: p.hex }) : personaAccent(p.color, p.style);
    out.push({ id: p.ref.id, name: p.name, role: p.role, color: accent.accent, onColor: accent.onAccent, photo: p.photo, free: p.ref.kind === 'local', system: p.system });
  }
  return out;
}

/** The persona a sitemap is seen as, while it still exists. */
export function knownAs(project: Project, as: Id | null): Id | null {
  return as && sitemapPersonas(project).some((p) => p.id === as) ? as : null;
}

/** The personas presenting goes through, those that still exist. */
export function presentPersonas(project: Project, sitemap: Sitemap): Id[] {
  if (!sitemap.presentAs?.length) return [];
  const known = new Set(sitemapPersonas(project).map((p) => p.id));
  return sitemap.presentAs.filter((id) => known.has(id));
}

/** What presenting the sitemap goes through after its overview: see presentParts. */
export function sitemapPlan(project: Project, sitemap: Sitemap, folded: Record<Id, true>, as: Id | null): PresentPart[] {
  return presentParts(sitemap, (id) => !!folded[id], { as: knownAs(project, as), personas: presentPersonas(project, sitemap) });
}

/**
 * Who the sitemap is seen as, and whether what that persona doesn't reach is
 * hidden: presenting and exports hide it; the overview of a presentation
 * persona by persona shows everyone.
 */
export function shownAs(
  project: Project,
  sitemap: Sitemap,
  st: { presentStep: number | null; folded: Record<Id, true>; sitemapAs: Id | null; sitemapAsMode: 'dim' | 'hide'; sitemapExporting: boolean },
): { as: Id | null; hide: boolean } {
  const as = knownAs(project, st.sitemapAs);
  if (st.presentStep === null) return { as, hide: st.sitemapExporting || st.sitemapAsMode === 'hide' };
  if (st.presentStep < 0) return { as: presentPersonas(project, sitemap).length ? null : as, hide: true };
  const part = sitemapPlan(project, sitemap, st.folded, st.sitemapAs)[st.presentStep];
  return { as: part?.as ?? null, hide: true };
}
