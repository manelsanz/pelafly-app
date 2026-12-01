/**
 * Gesto de volver atrás arrastrando desde el borde izquierdo.
 *
 * Se implementa a mano en vez de usar el del sistema porque ninguno de los dos
 * sirve aquí: el de iOS (`allowsBackForwardNavigationGestures`) navega el
 * historial del WebView, que con `HashRouter` son entradas del mismo
 * documento y no enseñan nada; y el de Android no puede previsualizar lo que
 * hay pintado dentro del WebView. Pintándolo nosotros sale igual en los dos.
 *
 * Devuelve el desplazamiento en píxeles mientras se arrastra, o `null` cuando
 * no hay gesto en curso, que es la señal para no montar la previsualización.
 */
import { useEffect, useRef, useState } from "react";

/** Ancho de la franja del borde que empieza el gesto. */
const EDGE_WIDTH = 28;

/** Cuánto hay que arrastrar en horizontal antes de dar el gesto por bueno. */
const START_THRESHOLD = 10;

/** Si el dedo va claramente en vertical, es scroll: se suelta el gesto. */
const VERTICAL_GIVE_UP = 14;

/** Parte del ancho que hay que recorrer para que al soltar se navegue. */
const COMMIT_RATIO = 0.4;

/** Velocidad (px/ms) que confirma el gesto aunque no se llegue a la mitad. */
const COMMIT_VELOCITY = 0.5;

type Drag = {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastT: number;
  velocity: number;
  active: boolean;
};

export function useEdgeSwipeBack(parent: string | null, onCommit: (parent: string) => void) {
  const [offset, setOffset] = useState<number | null>(null);
  const [settling, setSettling] = useState(false);
  const drag = useRef<Drag | null>(null);

  // Se guardan en refs para que el efecto se suscriba una sola vez y no en
  // cada render: volver a enganchar los listeners a media pasada cortaría el
  // gesto por la mitad.
  const parentRef = useRef(parent);
  parentRef.current = parent;
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!parentRef.current) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (event.clientX > EDGE_WIDTH) return;
      // Un diálogo abierto se lleva el gesto: ahí atrás significa cerrarlo, y
      // de eso se encarga el botón del sistema, no este arrastre.
      if (document.querySelector("jelly-dialog[open]")) return;
      drag.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastT: event.timeStamp,
        velocity: 0,
        active: false,
      };
    };

    const onPointerMove = (event: PointerEvent) => {
      const state = drag.current;
      if (!state || event.pointerId !== state.pointerId) return;

      const dx = event.clientX - state.startX;
      const dy = Math.abs(event.clientY - state.startY);

      if (!state.active) {
        // Mientras no esté decidido, se deja pasar: si el dedo va en vertical
        // el gesto era un scroll y hay que devolvérselo a la página.
        if (dy > VERTICAL_GIVE_UP && dy > Math.abs(dx)) {
          drag.current = null;
          return;
        }
        if (dx < START_THRESHOLD) return;
        state.active = true;
        setSettling(false);
      }

      const dt = event.timeStamp - state.lastT;
      if (dt > 0) state.velocity = (event.clientX - state.lastX) / dt;
      state.lastX = event.clientX;
      state.lastT = event.timeStamp;

      // Ya es un arrastre nuestro: que el navegador no intente nada con él.
      if (event.cancelable) event.preventDefault();
      setOffset(Math.max(0, dx));
    };

    const onPointerEnd = (event: PointerEvent) => {
      const state = drag.current;
      if (!state || event.pointerId !== state.pointerId) return;
      drag.current = null;
      if (!state.active) return;

      const dx = Math.max(0, event.clientX - state.startX);
      const commit =
        dx > window.innerWidth * COMMIT_RATIO || state.velocity > COMMIT_VELOCITY;

      // En los dos casos se anima hasta el final antes de soltar la
      // previsualización: quitarla en seco delataría el truco.
      setSettling(true);
      setOffset(commit ? window.innerWidth : 0);

      const target = parentRef.current;
      window.setTimeout(() => {
        setOffset(null);
        setSettling(false);
        if (commit && target) commitRef.current(target);
      }, 240);
    };

    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: false });
    window.addEventListener("pointerup", onPointerEnd);
    window.addEventListener("pointercancel", onPointerEnd);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);
    };
  }, []);

  // Al cambiar de pantalla se corta cualquier gesto a medias.
  useEffect(() => {
    if (!parent) {
      drag.current = null;
      setOffset(null);
      setSettling(false);
    }
  }, [parent]);

  return { offset, settling };
}
