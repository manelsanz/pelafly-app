/**
 * Volver atrás: botón del sistema en Android y gesto desde el borde izquierdo.
 *
 * Las dos entradas acaban en la misma función para que hagan siempre lo mismo.
 *
 * Sobre el "predictive back" de Android: el sistema no puede previsualizar la
 * pantalla anterior de esta app. Su animación enseña la *actividad* anterior, y
 * aquí solo hay una, un WebView con todas las pantallas dentro; el sistema no
 * sabe qué hay pintado dentro. Además Tauri registra un
 * `OnBackPressedCallback(true)` siempre activo, y mientras algo consume el
 * gesto Android no dibuja su transición. Así que la previsualización la
 * pintamos nosotros en el DOM, y de paso sale igual en iOS y en Android en vez
 * de depender de lo que traiga cada sistema.
 */
import { useCallback, useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";

/**
 * A qué pantalla se vuelve desde cada una.
 *
 * Solo las de detalle tienen padre. Desde una pestaña no se vuelve a ninguna
 * parte: son cuatro sitios entre los que se salta, no una pila, y en iOS el
 * gesto tampoco hace nada en la raíz de una pestaña.
 */
export function parentRouteOf(pathname: string): string | null {
  if (pathname.startsWith("/grupos/")) return "/grupos";
  if (pathname === "/cuentas/importar") return "/cuentas";
  return null;
}

/**
 * Cierra el diálogo abierto, si lo hay.
 *
 * Se busca en el DOM en vez de llevar la cuenta en React porque los diálogos
 * los abre cada pantalla por su cuenta y no hay un registro central. Se pone
 * `open = false` (y no se quita el atributo) para que Jelly cierre con su
 * animación y emita `close`, que es lo que devuelve el estado de React a su
 * sitio.
 */
function closeOpenDialog(): boolean {
  const dialog = document.querySelector("jelly-dialog[open]") as { open: boolean } | null;
  if (!dialog) return false;
  dialog.open = false;
  return true;
}

/**
 * Las dos formas de volver atrás, compartiendo el rastro del historial.
 *
 * Al navegar se prefiere `-1` cuando de verdad se vino del padre, para no
 * dejar basura en el historial. Cuando no (por ejemplo, al abrir un grupo
 * desde el Resumen), se va al padre reemplazando la entrada actual: así lo que
 * se ve al soltar coincide con lo que se estaba previsualizando, y el
 * historial no se llena de idas y venidas.
 */
export function useBackNavigation() {
  const navigate = useNavigate();
  const location = useLocation();

  // De dónde se venía, para saber si `-1` lleva al padre o a otra parte.
  const previous = useRef<string | null>(null);
  const current = useRef(location.pathname);
  useEffect(() => {
    if (current.current !== location.pathname) {
      previous.current = current.current;
      current.current = location.pathname;
    }
  }, [location.pathname]);

  /** Sube a la pantalla padre. La usa el gesto, que ya sabe cuál es. */
  const goToParent = useCallback(
    (parent: string) => {
      if (previous.current === parent) navigate(-1);
      else navigate(parent, { replace: true });
    },
    [navigate],
  );

  /**
   * Atrás "a secas", para el botón del sistema. Devuelve `false` si no había
   * nada que cerrar ni a donde volver, para que quien llama decida.
   */
  const goBack = useCallback(() => {
    if (closeOpenDialog()) return true;
    const parent = parentRouteOf(current.current);
    if (!parent) return false;
    goToParent(parent);
    return true;
  }, [goToParent]);

  return { goBack, goToParent };
}

/**
 * Botón y gesto de atrás del sistema en Android.
 *
 * Tauri deja un `OnBackPressedCallback` siempre activo que, si nadie escucha,
 * hace `webView.goBack()` y cierra la app cuando no queda historial. En cuanto
 * hay un oyente deja de hacer nada por su cuenta y la decisión pasa a ser
 * nuestra: por eso aquí hay que ocuparse también de salir de la app.
 *
 * Fuera de Android el evento no llega nunca, así que en escritorio y en el
 * navegador esto no hace nada.
 */
export function useSystemBackButton(goBack: () => boolean) {
  // El handler va en una ref para no volver a suscribirse en cada render.
  const saved = useRef(goBack);
  saved.current = goBack;

  useEffect(() => {
    let unregister: (() => void) | undefined;
    let cancelled = false;

    void import("@tauri-apps/api/app")
      .then(({ onBackButtonPress }) =>
        onBackButtonPress(({ canGoBack }) => {
          if (saved.current()) return;
          // Nada que cerrar ni a donde subir: se deja que mande el historial
          // del WebView y, si tampoco hay, la app se cierra como cualquier otra.
          if (canGoBack) window.history.back();
          else
            void import("@tauri-apps/api/window")
              .then((w) => w.getCurrentWindow().close())
              .catch(() => {});
        }),
      )
      .then((listener) => {
        if (cancelled) void listener.unregister();
        else unregister = () => void listener.unregister();
      })
      .catch(() => {
        // En escritorio y en el navegador no hay botón de atrás del sistema.
      });

    return () => {
      cancelled = true;
      unregister?.();
    };
  }, []);
}
