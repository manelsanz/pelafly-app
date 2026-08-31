/**
 * Tema de Konsta según la plataforma de compilación/ejecución.
 *
 * Tauri no deja marca directa en el bundle de qué móvil es, pero el user agent
 * del WebView sí lo dice: Android usa un WebView que se identifica como
 * "Android" y el WKWebView de iOS incluye iPhone/iPad. En escritorio (y en un
 * navegador normal) se elige iOS, que es el tema más neutro con ratón.
 */
import type { Settings } from "../store/types";

export type KonstaTheme = "ios" | "material";

/** El tema que le tocaría a esta plataforma si nadie lo fuerza en Ajustes. */
export function detectKonstaTheme(): KonstaTheme {
  return /android/i.test(navigator.userAgent) ? "material" : "ios";
}

/** El tema efectivo: lo que diga Ajustes, y si dice "auto", la plataforma. */
export function resolveKonstaTheme(uiTheme: Settings["uiTheme"]): KonstaTheme {
  return uiTheme === "auto" ? detectKonstaTheme() : uiTheme;
}
