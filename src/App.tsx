/**
 * Shell de la app: tema, navegación y rutas.
 *
 * Se usa `HashRouter` en vez de `BrowserRouter` porque en producción Tauri
 * sirve la app desde un protocolo propio y una ruta profunda recargada
 * (`/grupos/abc`) daría 404. Con hash, la navegación no sale nunca del
 * documento.
 */
import type { CSSProperties } from "react";
import { HashRouter, NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";

import styles from "./App.module.css";
import { JTheme, JToaster } from "./ui/jelly";
import { parentRouteOf, useBackNavigation, useSystemBackButton } from "./ui/backNavigation";
import { useEdgeSwipeBack } from "./ui/useEdgeSwipeBack";
import { useStore } from "./store/useStore";
import { Dashboard } from "./screens/Dashboard";
import { Groups } from "./screens/Groups";
import { GroupDetail } from "./screens/GroupDetail";
import { Accounts } from "./screens/Accounts";
import { ImportWizard } from "./screens/ImportWizard";
import { Settings } from "./screens/Settings";

/**
 * Las cuatro secciones de la app.
 *
 * Importar no está: es algo que se hace de vez en cuando, no un sitio donde se
 * viva, así que cuelga de Cuentas (`/cuentas/importar`). Al ser una ruta hija,
 * la pestaña de Cuentas se queda encendida mientras se importa.
 */
const TABS = [
  { to: "/", icon: "📊", label: "Resumen" },
  { to: "/cuentas", icon: "💳", label: "Cuentas" },
  { to: "/grupos", icon: "👥", label: "Grupos" },
  { to: "/configuracion", icon: "⚙️", label: "Configuración" },
] as const;

function BottomNav() {
  return (
    <nav className={styles.nav} aria-label="Secciones">
      {TABS.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          // `end` solo en la raíz: sin él, "/" quedaría activa en todas las rutas.
          end={tab.to === "/"}
          className={styles.navItem}
        >
          <span className={styles.navIcon} aria-hidden="true">
            {tab.icon}
          </span>
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}

/**
 * Las rutas.
 *
 * Se sacan a un componente porque se pintan dos veces: la pantalla actual y,
 * mientras dura el gesto de volver atrás, la de debajo con otra `location`.
 */
function AppRoutes({ location }: { location?: string }) {
  return (
    <Routes location={location}>
      <Route path="/" element={<Dashboard />} />
      <Route path="/cuentas" element={<Accounts />} />
      <Route path="/cuentas/importar" element={<ImportWizard />} />
      <Route path="/grupos" element={<Groups />} />
      <Route path="/grupos/:groupId" element={<GroupDetail />} />
      <Route path="/configuracion" element={<Settings />} />
      {/* Cualquier ruta desconocida vuelve al resumen. */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function Shell() {
  const location = useLocation();
  const parent = parentRouteOf(location.pathname);

  const { goBack, goToParent } = useBackNavigation();
  useSystemBackButton(goBack);
  const { offset, settling } = useEdgeSwipeBack(parent, goToParent);

  const dragging = offset !== null && parent !== null;
  // La de debajo se mueve menos que la de arriba, como en iOS: da sensación de
  // profundidad, de que llevaba ahí todo el rato esperando.
  const progress = dragging ? Math.min(offset / window.innerWidth, 1) : 0;

  const front: CSSProperties = dragging ? { transform: `translate3d(${offset}px,0,0)` } : {};
  const back: CSSProperties = {
    transform: `translate3d(${(progress - 1) * 25}%,0,0)`,
    opacity: 0.6 + progress * 0.4,
  };

  return (
    <div
      className={[styles.app, dragging && styles.dragging, settling && styles.settling]
        .filter(Boolean)
        .join(" ")}
    >
      {dragging && parent && (
        // La pantalla a la que se va, pintada de verdad y no una captura: es la
        // misma que se verá al soltar. Sin eventos, que aún no es la de delante.
        <div className={styles.peek} aria-hidden="true" style={back}>
          <main className={styles.main}>
            <div className={`${styles.content} flow`}>
              <AppRoutes location={parent} />
            </div>
          </main>
        </div>
      )}

      {/* El `main` es el único elemento con scroll de la app; el ancho máximo lo
          pone `content` por dentro para que la barra de scroll quede en el
          borde de la ventana. La clase global `flow` es la que separa entre sí
          los bloques de cualquier pantalla, para que ninguna tenga que ir
          poniendo márgenes bloque a bloque. */}
      <main className={styles.main} style={front}>
        <div className={`${styles.content} flow`}>
          <AppRoutes />
        </div>
      </main>

      {/* Franja translúcida de arriba: el contenido pasa por debajo y se
          difumina en vez de cortarse. Abajo lo hace la propia barra.
          Decorativa y sin eventos. */}
      <div className={styles.edge} aria-hidden="true" />
      <BottomNav />
    </div>
  );
}

export default function App() {
  const settings = useStore((state) => state.settings);

  return (
    <JTheme mode={settings.themeMode} accent={settings.accent}>
      <HashRouter>
        <Shell />
        <JToaster />
      </HashRouter>
    </JTheme>
  );
}
