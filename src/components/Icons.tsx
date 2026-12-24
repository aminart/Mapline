// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

import type { ReactNode } from 'react';
import logoMapline from '../assets/mapline.svg';

function Svg({ size = 16, width = 2, children }: { size?: number; width?: number; children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

type P = { size?: number };

export const PlusIcon = ({ size }: P) => (
  <Svg size={size} width={2.4}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);
/** A clipboard: paste. */
export const PasteIcon = ({ size = 14 }: P) => (
  <Svg size={size}>
    <rect x="8" y="2" width="8" height="4" rx="1" />
    <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
  </Svg>
);
export const PipetteIcon = ({ size = 14 }: P) => (
  <Svg size={size}>
    <path d="m14.5 6.5 3-3a2.1 2.1 0 0 1 3 3l-3 3" />
    <path d="m12.5 5.5 6 6" />
    <path d="M15.5 8.5 6 18l-3 1 1-3 9.5-9.5" />
  </Svg>
);
export const MinusIcon = ({ size }: P) => (
  <Svg size={size} width={2.4}>
    <path d="M5 12h14" />
  </Svg>
);
export const CloseIcon = ({ size = 13 }: P) => (
  <Svg size={size} width={2.2}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Svg>
);
export const ChevronLeft = ({ size = 14 }: P) => (
  <Svg size={size} width={2.4}>
    <path d="m15 6-6 6 6 6" />
  </Svg>
);
export const ChevronRight = ({ size = 14 }: P) => (
  <Svg size={size} width={2.4}>
    <path d="m9 6 6 6-6 6" />
  </Svg>
);
export const ChevronDown = ({ size = 14 }: P) => (
  <Svg size={size} width={2.4}>
    <path d="m6 9 6 6 6-6" />
  </Svg>
);
/** A decision point, as on choice cards. */
export const DiamondIcon = ({ size = 14, filled }: P & { filled?: boolean }) => (
  <Svg size={size}>
    <path d="M12 3l9 9-9 9-9-9z" fill={filled ? 'currentColor' : 'none'} />
  </Svg>
);
export const UndoIcon = ({ size = 18 }: P) => (
  <Svg size={size}>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h11a5 5 0 0 1 0 10h-3" />
  </Svg>
);
export const RedoIcon = ({ size = 18 }: P) => (
  <Svg size={size}>
    <path d="m15 14 5-5-5-5" />
    <path d="M20 9H9a5 5 0 0 0 0 10h3" />
  </Svg>
);
export const DownloadIcon = ({ size = 16 }: P) => (
  <Svg size={size}>
    <path d="M12 3v12" />
    <path d="m7 10 5 5 5-5" />
    <path d="M5 21h14" />
  </Svg>
);
export const FolderIcon = ({ size = 16 }: P) => (
  <Svg size={size}>
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  </Svg>
);
export const CursorIcon = ({ size = 15 }: P) => (
  <Svg size={size}>
    <path d="M5 3l14 8-6 2-2 6z" />
  </Svg>
);
export const LinkIcon = ({ size = 15 }: P) => (
  <Svg size={size}>
    <path d="M4 18c6 0 4-12 12-12" />
    <path d="m13 3 3 3-3 3" />
    <circle cx="4" cy="18" r="1.5" />
  </Svg>
);
export const ImageIcon = ({ size = 26 }: P) => (
  <Svg size={size} width={1.8}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <circle cx="9" cy="10" r="1.8" />
    <path d="m21 16-5-5-9 9" />
  </Svg>
);
/** Two corner brackets: reframe a picture. */
export const CropIcon = ({ size = 13 }: P) => (
  <Svg size={size} width={2}>
    <path d="M6 2v14a2 2 0 0 0 2 2h14" />
    <path d="M18 22V8a2 2 0 0 0-2-2H2" />
  </Svg>
);
/** A small picture inside a larger frame: show the whole image. */
export const FitContainIcon = ({ size = 13 }: P) => (
  <Svg size={size} width={2}>
    <rect x="2" y="4" width="20" height="16" rx="2" />
    <rect x="8" y="8" width="8" height="8" rx="1" />
  </Svg>
);
/** Arrows to the corners: fill the frame. */
export const FitCoverIcon = ({ size = 13 }: P) => (
  <Svg size={size} width={2}>
    <path d="M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6" />
  </Svg>
);
export const LogoIcon = ({ size = 28 }: P) => (
  <img src={logoMapline} alt="" width={size} height={size} style={{ display: 'block', flexShrink: 0 }} />
);
export const GripIcon = ({ size = 14 }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="9" cy="6" r="1.6" />
    <circle cx="15" cy="6" r="1.6" />
    <circle cx="9" cy="12" r="1.6" />
    <circle cx="15" cy="12" r="1.6" />
    <circle cx="9" cy="18" r="1.6" />
    <circle cx="15" cy="18" r="1.6" />
  </svg>
);
export const PlayIcon = ({ size = 16 }: P) => (
  <Svg size={size}>
    <path d="M7 4.5v15l12-7.5z" />
  </Svg>
);
export const TagIcon = ({ size = 15 }: P) => (
  <Svg size={size}>
    <path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z" />
    <circle cx="8" cy="8" r="1.5" />
  </Svg>
);
export const LineIcon = ({ size = 14 }: P) => (
  <Svg size={size}>
    <path d="M3 12h3M10 12h4M18 12h3" />
  </Svg>
);
/** A dashed line with a small arrow pointing up: a line above. */
export const LineAboveIcon = ({ size = 14 }: P) => (
  <Svg size={size}>
    <path d="M3 8h3M10 8h4M18 8h3M12 20v-8M9 15l3-3 3 3" />
  </Svg>
);
export const CheckIcon = ({ size = 14 }: P) => (
  <Svg size={size}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Svg>
);
/** Two stacked cards: an alternative below. */
export const SplitIcon = ({ size = 13 }: P) => (
  <Svg size={size}>
    <rect x="5" y="3" width="14" height="7" rx="1.5" />
    <rect x="5" y="14" width="14" height="7" rx="1.5" />
  </Svg>
);
export const NoteIcon = ({ size = 13 }: P) => (
  <Svg size={size}>
    <path d="M5 4h14a1 1 0 0 1 1 1v10l-5 5H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
    <path d="M15 20v-4a1 1 0 0 1 1-1h4M8 9h8M8 13h5" />
  </Svg>
);
/** A tick over a cross: needs and frustrations. */
export const NeedsIcon = ({ size = 14 }: P) => (
  <Svg size={size}>
    <path d="M3 7.5l2.5 2.5L10 5.5M14 7.5h7M4 15l5 5M9 15l-5 5M14 17.5h7" />
  </Svg>
);
export const EyeIcon = ({ size = 14 }: P) => (
  <Svg size={size}>
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </Svg>
);
export const PersonIcon = ({ size = 14 }: P) => (
  <Svg size={size}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
  </Svg>
);
export const MapIcon = ({ size = 14 }: P) => (
  <Svg size={size}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M3 10h18M9 10v10" />
  </Svg>
);
export const CameraIcon = ({ size = 15 }: P) => (
  <Svg size={size}>
    <rect x="3" y="6" width="18" height="14" rx="2" />
    <circle cx="12" cy="13" r="3.5" />
    <path d="M8 6l2-2h4l2 2" />
  </Svg>
);
export const FlowIcon = ({ size = 14 }: P) => (
  <Svg size={size}>
    <rect x="2" y="9" width="6" height="6" rx="1" />
    <path d="M8 12h4M16 12l3-3 3 3-3 3z" />
  </Svg>
);
export const PencilIcon = ({ size = 12 }: P) => (
  <Svg size={size}>
    <path d="M4 20h4L19 9l-4-4L4 16z" />
    <path d="M14 6l4 4" />
  </Svg>
);
/** A strip of film frames: the storyboard row. */
export const StoryboardIcon = ({ size = 15 }: P) => (
  <Svg size={size}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="M3 9.5h18M8 5v4.5M13 5v4.5M18 5v4.5" />
  </Svg>
);
/** A curved arrow back: put the default style back. */
export const ResetIcon = ({ size = 15 }: P) => (
  <Svg size={size}>
    <path d="M4 12a8 8 0 1 0 2.5-5.8" />
    <path d="M4 3.5V8h4.5" />
  </Svg>
);
export const TrashIcon = ({ size = 15 }: P) => (
  <Svg size={size}>
    <path d="M4 7h16M10 7V4h4v3M6.5 7l1 13h9l1-13" />
  </Svg>
);
/** A small tree of screens: a sitemap. */
export const SitemapIcon = ({ size = 14 }: P) => (
  <Svg size={size}>
    <rect x="9" y="3" width="6" height="5" rx="1" />
    <rect x="3" y="16" width="6" height="5" rx="1" />
    <rect x="15" y="16" width="6" height="5" rx="1" />
    <path d="M12 8v4M6 16v-2.5h12V16" />
  </Svg>
);
/** Lines indented under one another: a list view. */
export const ListIcon = ({ size = 15 }: P) => (
  <Svg size={size}>
    <path d="M4 6h16M8 12h12M12 18h8" />
  </Svg>
);
/** A screen and a dashed one beside it: add on the same level. */
export const AddSiblingIcon = ({ size = 15 }: P) => (
  <Svg size={size}>
    <rect x="2.5" y="8" width="8" height="8" rx="1.5" />
    <rect x="13.5" y="8" width="8" height="8" rx="1.5" strokeDasharray="2.5 2" />
  </Svg>
);
/** A screen and a dashed one under it: add a sub-screen. */
export const AddChildIcon = ({ size = 15 }: P) => (
  <Svg size={size}>
    <rect x="8" y="2.5" width="8" height="6" rx="1.5" />
    <path d="M12 8.5v4" />
    <rect x="8" y="15.5" width="8" height="6" rx="1.5" strokeDasharray="2.5 2" />
  </Svg>
);
/** Chevrons apart: expand every branch. */
export const ExpandIcon = ({ size = 15 }: P) => (
  <Svg size={size}>
    <path d="M7 9l5-5 5 5M7 15l5 5 5-5" />
  </Svg>
);
/** Chevrons together: collapse the branches. */
export const CollapseIcon = ({ size = 15 }: P) => (
  <Svg size={size}>
    <path d="M7 4l5 5 5-5M7 20l5-5 5 5" />
  </Svg>
);
/** A globe: a screen reached from everywhere. */
export const GlobeIcon = ({ size = 15 }: P) => (
  <Svg size={size}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c2.5 2.7 3.5 5.7 3.5 9s-1 6.3-3.5 9c-2.5-2.7-3.5-5.7-3.5-9s1-6.3 3.5-9z" />
  </Svg>
);
/** A funnel: filter. */
export const FilterIcon = ({ size = 14 }: P) => (
  <Svg size={size}>
    <path d="M4 5h16l-6 7.5V19l-4-2v-4.5z" />
  </Svg>
);
/** A window with a title bar: a modal. */
export const ModalIcon = ({ size = 11 }: P) => (
  <Svg size={size} width={2.6}>
    <rect x="4" y="5" width="16" height="14" rx="2" />
    <path d="M4 9.5h16" />
  </Svg>
);
/** An exclamation mark: an error message. */
export const ErrorMarkIcon = ({ size = 11 }: P) => (
  <Svg size={size} width={3}>
    <path d="M12 5v9M12 19v.01" />
  </Svg>
);
/** An "i": an information message. */
export const InfoMarkIcon = ({ size = 11 }: P) => (
  <Svg size={size} width={3}>
    <path d="M12 11v8M12 5v.01" />
  </Svg>
);

/** Four corners pointing out: fit the document to the window. */
export const FitIcon = ({ size }: P) => (
  <Svg size={size}>
    <path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" />
  </Svg>
);
/** Three people linked to one another: persona links. */
export const PersonLinksIcon = ({ size = 14 }: P) => (
  <Svg size={size}>
    <circle cx="5" cy="6" r="2.5" />
    <circle cx="19" cy="7" r="2.5" />
    <circle cx="11" cy="18" r="2.5" />
    <path d="M7.5 6.3l9 .5M6.2 8.3l3.6 7.5M17.6 9.2l-5.2 6.6" />
  </Svg>
);
/** Circles around a dot: a view centred on one persona. */
export const CirclesIcon = ({ size = 15 }: P) => (
  <Svg size={size}>
    <circle cx="12" cy="12" r="2.5" />
    <circle cx="12" cy="12" r="8.5" />
  </Svg>
);
/** A dashed rectangle: a zone. */
export const ZoneIcon = ({ size = 15 }: P) => (
  <Svg size={size}>
    <rect x="3" y="5" width="18" height="14" rx="2.5" strokeDasharray="3 2.5" />
    <path d="M6.5 9h5" />
  </Svg>
);
/** A target: centre on this. */
export const CenterIcon = ({ size = 15 }: P) => (
  <Svg size={size}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
  </Svg>
);
/** Two arrows opposite ways: reverse. */
export const SwapIcon = ({ size = 15 }: P) => (
  <Svg size={size}>
    <path d="M4 8h15l-3-3M20 16H5l3 3" />
  </Svg>
);
