/**
 * Shell de la app: tema, navegación y rutas.
 *
 * Se usa `HashRouter` en vez de `BrowserRouter` porque en producción Tauri
 * sirve la app desde un protocolo propio y una ruta profunda recargada
 * (`/grupos/abc`) daría 404. Con hash, la navegación no sale nunca del
 * documento.
 *
 * Cada pantalla monta su propia `Page` de Konsta, que es el elemento con
 * scroll: la `Tabbar` va fija por encima y las páginas reservan su hueco con
 * `page-with-tabbar`. El tema (iOS o Material) y el modo oscuro salen de
 * Ajustes; el modo oscuro se refleja además con la clase `dark` en <html>, que
 * es la que consumen tanto los componentes de Konsta como los estilos propios.
 */
import { useEffect, useState } from "react";
import { HashRouter, NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { App as KonstaApp, Tabbar, TabbarLink } from "konsta/react";

import { resolveKonstaTheme } from "./lib/platform";
import { AppToaster } from "./ui/toast";
import { IconAccounts, IconGroups, IconSettings, IconSummary } from "./ui/icons";
import { useStore } from "./store/useStore";
import { Dashboard } from "./screens/Dashboard";
import { Accounts } from "./screens/Accounts";
import { Groups } from "./screens/Groups";
import { GroupDetail } from "./screens/GroupDetail";
import { ImportWizard } from "./screens/ImportWizard";
import { Settings } from "./screens/Settings";

/**
 * Las cuatro secciones de la app.
 *
 * Importar no está: es una acción que se hace de vez en cuando, no un sitio
 * donde se vive, así que cuelga de Cuentas (`/cuentas/importar`) y por eso la
 * pestaña de Cuentas se queda encendida mientras se importa.
 *
 * Los iconos son SVG y no emojis: los emojis los pinta cada sistema a su
 * manera, no siguen al color del tema y en la barra se veían como pegatinas.
 * Los emojis que salen por la app son otra cosa, son datos que elige el
 * usuario para sus categorías, cuentas y grupos.
 */
const TABS = [
  { to: "/", label: "Resumen", Icon: IconSummary },
  { to: "/cuentas", label: "Cuentas", Icon: IconAccounts },
  { to: "/grupos", label: "Grupos", Icon: IconGroups },
  { to: "/configuracion", label: "Configuración", Icon: IconSettings },
] as const;

function BottomNav() {
  const location = useLocation();

  return (
    <Tabbar labels icons className="fixed bottom-0 left-0" innerClassName="gap-1">
      {TABS.map(({ to, label, Icon }) => (
        // `end` solo importa al NavLink (que activa su propia clase); a
        // TabbarLink le llega ya calculado si la ruta coincide.
        <TabbarLink
          key={to}
          component={NavLink}
          className="px-1"
          linkProps={{ to, end: to === "/" }}
          active={to === "/" ? location.pathname === "/" : location.pathname.startsWith(to)}
          icon={<Icon width={24} height={24} />}
          label={<span className="tab-label">{label}</span>}
        />
      ))}
    </Tabbar>
  );
}

export default function App() {
  const settings = useStore((state) => state.settings);

  const theme = resolveKonstaTheme(settings.uiTheme);

  // Modo oscuro efectivo: "auto" sigue a prefers-color-scheme en vivo.
  const [dark, setDark] = useState(() => resolveDark(settings.themeMode));

  useEffect(() => {
    const apply = () => setDark(resolveDark(settings.themeMode));
    apply();
    if (settings.themeMode !== "auto") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [settings.themeMode]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  return (
    <KonstaApp
      theme={theme}
      dark={dark}
      // El color de acento elegido en Ajustes; "mint" es el primario por
      // defecto y no necesita clase.
      className={settings.accent !== "mint" ? `k-color-brand-${settings.accent}` : undefined}
    >
      <HashRouter>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/cuentas" element={<Accounts />} />
          <Route path="/cuentas/importar" element={<ImportWizard />} />
          <Route path="/grupos" element={<Groups />} />
          <Route path="/grupos/:groupId" element={<GroupDetail />} />
          <Route path="/configuracion" element={<Settings />} />
          {/* Cualquier ruta desconocida vuelve al resumen. */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <BottomNav />
        <AppToaster />
      </HashRouter>
    </KonstaApp>
  );
}

function resolveDark(mode: "light" | "dark" | "auto"): boolean {
  if (mode === "light") return false;
  if (mode === "dark") return true;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}
