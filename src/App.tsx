/**
 * Shell de la app: tema, navegación y rutas.
 *
 * Se usa `HashRouter` en vez de `BrowserRouter` porque en producción Tauri
 * sirve la app desde un protocolo propio y una ruta profunda recargada
 * (`/grupos/abc`) daría 404. Con hash, la navegación no sale nunca del
 * documento.
 */
import { HashRouter, NavLink, Navigate, Route, Routes } from "react-router-dom";

import { JTheme, JToaster } from "./ui/jelly";
import { useStore } from "./store/useStore";
import { Dashboard } from "./screens/Dashboard";
import { Groups } from "./screens/Groups";
import { GroupDetail } from "./screens/GroupDetail";
import { Transactions } from "./screens/Transactions";
import { ImportWizard } from "./screens/ImportWizard";
import { Settings } from "./screens/Settings";

const TABS = [
  { to: "/", icon: "📊", label: "Resumen" },
  { to: "/grupos", icon: "👥", label: "Grupos" },
  { to: "/movimientos", icon: "💳", label: "Movimientos" },
  { to: "/importar", icon: "📥", label: "Importar" },
  { to: "/ajustes", icon: "⚙️", label: "Ajustes" },
] as const;

function BottomNav() {
  return (
    <nav className="nav" aria-label="Secciones">
      {TABS.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          // `end` solo en la raíz: sin él, "/" quedaría activa en todas las rutas.
          end={tab.to === "/"}
          className="nav__item"
        >
          <span className="nav__icon" aria-hidden="true">
            {tab.icon}
          </span>
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}

export default function App() {
  const settings = useStore((state) => state.settings);

  return (
    <JTheme mode={settings.themeMode} accent={settings.accent}>
      <HashRouter>
        <div className="app">
          {/* `app__main` es el único elemento con scroll de la app; el ancho
              máximo lo pone `app__content` por dentro para que la barra de
              scroll quede en el borde de la ventana. */}
          <main className="app__main">
            <div className="app__content">
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/grupos" element={<Groups />} />
                <Route path="/grupos/:groupId" element={<GroupDetail />} />
                <Route path="/movimientos" element={<Transactions />} />
                <Route path="/importar" element={<ImportWizard />} />
                <Route path="/ajustes" element={<Settings />} />
                {/* Cualquier ruta desconocida vuelve al resumen. */}
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </div>
          </main>
          <BottomNav />
        </div>
        <JToaster />
      </HashRouter>
    </JTheme>
  );
}
