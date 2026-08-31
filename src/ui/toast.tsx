/**
 * Avisos emergentes ("toasts") sobre el componente Toast de Konsta.
 *
 * Se mantiene la API de función suelta (`toast("...")`) que ya usaban las
 * pantallas: un mini pub/sub externo al árbol de React evita tener que pasar
 * contextos o props por todas partes.
 */
import { useEffect, useState, type ComponentProps } from "react";
import { Toast } from "konsta/react";

export type ToastTone = "info" | "success" | "warning" | "danger";

type ToastData = { id: number; message: string; tone: ToastTone };

type ToastColors = ComponentProps<typeof Toast>["colors"];

let listeners: ((data: ToastData) => void)[] = [];
let counter = 0;

export function toast(message: string, tone: ToastTone = "info") {
  const data = { id: ++counter, message, tone };
  for (const listener of listeners) listener(data);
}

/**
 * Color de fondo por tono.
 *
 * Konsta pide clases de Tailwind aquí, no variables, así que los hex van
 * escritos. Son los del modo claro incluso en oscuro: el toast es una lámina
 * que flota sobre la app un par de segundos, y las variantes claras de los
 * tonos dejan el texto blanco casi ilegible encima. El tono "info" no lleva
 * color y se queda con el fondo por defecto de Konsta (esmerilado en iOS).
 *
 * El `dark:` repetido no sobra: en iOS el toast va dentro de un `Glass`, que
 * aporta `dark:bg-ios-dark-glass`. Como tailwind-merge solo resuelve conflictos
 * entre clases de la misma variante, un `bg-*` a secas no lo tapa y en modo
 * oscuro el aviso salía gris esmerilado en vez de verde o rojo.
 */
const TEXT_ON_FILL = { textIos: "text-white", textMaterial: "text-white dark:text-white" };

function filled(bg: string): ToastColors {
  return { bgIos: bg, bgMaterial: bg, ...TEXT_ON_FILL };
}

const TONE_COLORS: Record<ToastTone, ToastColors> = {
  info: {},
  success: filled("bg-[#1f9d6b] dark:bg-[#1f9d6b]"),
  warning: filled("bg-[#c07f18] dark:bg-[#c07f18]"),
  danger: filled("bg-[#d1425c] dark:bg-[#d1425c]"),
};

/** Punto único de renderizado de toasts; se monta una vez junto a la app. */
export function AppToaster() {
  const [current, setCurrent] = useState<ToastData | null>(null);

  useEffect(() => {
    const listener = (data: ToastData) => setCurrent(data);
    listeners.push(listener);
    return () => {
      listeners = listeners.filter((candidate) => candidate !== listener);
    };
  }, []);

  // Cada mensaje nuevo reinicia los 2,5 s desde cero: si llegan dos seguidos,
  // el segundo no se corta a mitad por el temporizador del primero.
  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => setCurrent(null), 2500);
    return () => clearTimeout(timer);
  }, [current]);

  if (!current) return null;

  return (
    // Konsta pega el toast al borde inferior, justo donde está la Tabbar fija.
    // Va en estilo en línea y no en clase porque su `bottom-safe-4` es una
    // utilidad propia que tailwind-merge no reconoce como conflicto: la clase
    // no la desplazaba y el aviso caía encima de la barra.
    <Toast
      opened
      colors={TONE_COLORS[current.tone]}
      style={{ bottom: "calc(var(--k-safe-area-bottom) + 5.5rem)" }}
    >
      {current.message}
    </Toast>
  );
}
