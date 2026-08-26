/**
 * Declaración de los custom elements de Jelly UI para JSX.
 *
 * Se mantienen laxos a propósito: la API con tipos de verdad son los wrappers
 * de `src/ui/jelly.tsx`, que son los que debería usar el resto de la app.
 * Estos tipos solo existen para que TypeScript acepte las etiquetas dentro de
 * esos wrappers.
 */
import type { DetailedHTMLProps, HTMLAttributes } from "react";

type JellyElement = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & {
  [attribute: string]: unknown;
};

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "jelly-accordion": JellyElement;
      "jelly-alert": JellyElement;
      "jelly-badge": JellyElement;
      "jelly-button": JellyElement;
      "jelly-card": JellyElement;
      "jelly-checkbox": JellyElement;
      "jelly-chip": JellyElement;
      "jelly-collapsible": JellyElement;
      "jelly-dialog": JellyElement;
      "jelly-divider": JellyElement;
      "jelly-drawer": JellyElement;
      "jelly-icon-button": JellyElement;
      "jelly-input": JellyElement;
      "jelly-label": JellyElement;
      "jelly-option": JellyElement;
      "jelly-progress": JellyElement;
      "jelly-segment": JellyElement;
      "jelly-segmented": JellyElement;
      "jelly-select": JellyElement;
      "jelly-skeleton": JellyElement;
      "jelly-slider": JellyElement;
      "jelly-spinner": JellyElement;
      "jelly-switch": JellyElement;
      "jelly-tab-panel": JellyElement;
      "jelly-tabs": JellyElement;
      "jelly-textarea": JellyElement;
      "jelly-theme": JellyElement;
      "jelly-toaster": JellyElement;
      "jelly-tooltip": JellyElement;
    }
  }
}

/** `jelly-toaster` publica esto en cuanto se monta. */
declare global {
  interface Window {
    jellyToast?: (
      message: string,
      options?: { tone?: "info" | "success" | "warning" | "danger"; duration?: number },
    ) => HTMLElement | undefined;
  }
}
