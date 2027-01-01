import type { Transition } from "framer-motion";

export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

/** Snappy spring for sliding indicators, pills, and segmented controls */
export const SPRING_INDICATOR: Transition = {
  type: "spring",
  stiffness: 520,
  damping: 38,
  mass: 0.75,
};

/** Smooth spring for layout panels like collapsible sidebars */
export const SPRING_PANEL: Transition = {
  type: "spring",
  stiffness: 420,
  damping: 36,
  mass: 0.85,
};

/** Fast, restrained transition for top-level tab views */
export const VIEW_TRANSITION: Transition = {
  duration: 0.17,
  ease: EASE_OUT,
};

/** Crisp transition for inner content swaps (events, pages, variables) */
export const CONTENT_TRANSITION: Transition = {
  duration: 0.14,
  ease: EASE_OUT,
};
