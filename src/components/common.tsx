/** Piezas de UI que se repiten en varias pantallas. */
import type { ReactNode } from "react";

import { JIconButton } from "../ui/jelly";
import { formatMonth } from "../lib/dates";

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div className="grow">
        <h1 className="page-header__title">{title}</h1>
        {subtitle && <p className="page-header__subtitle">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="section-title">{children}</h2>;
}

export function EmptyState({
  emoji,
  title,
  hint,
}: {
  emoji: string;
  title: string;
  hint?: string;
}) {
  return (
    <div className="empty">
      <span className="empty__emoji" aria-hidden="true">
        {emoji}
      </span>
      <strong>{title}</strong>
      {hint && (
        <p className="small" style={{ marginTop: 6 }}>
          {hint}
        </p>
      )}
    </div>
  );
}

/** Un dato suelto: etiqueta arriba, cifra grande debajo. */
export function Tile({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "positive" | "negative";
}) {
  const toneClass =
    tone === "positive" ? " amount--positive" : tone === "negative" ? " amount--negative" : "";
  return (
    <div className="tile">
      <div className="tile__label">{label}</div>
      <div className={`tile__value amount${toneClass}`}>{value}</div>
      {hint && <div className="tile__hint">{hint}</div>}
    </div>
  );
}

/** Navegación mes a mes. `month` es `YYYY-MM`. */
export function MonthPicker({
  month,
  onChange,
}: {
  month: string;
  onChange: (month: string) => void;
}) {
  const shift = (delta: number) => {
    const [year, monthNumber] = month.split("-").map(Number);
    // Se pasa por Date para que el salto de diciembre a enero lo haga el motor
    // y no una cadena de ifs.
    const d = new Date(year, monthNumber - 1 + delta, 1);
    onChange(`${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, "0")}`);
  };

  return (
    <div className="row" style={{ gap: 6 }}>
      <JIconButton label="Mes anterior" onClick={() => shift(-1)}>
        ‹
      </JIconButton>
      <span style={{ minWidth: 118, textAlign: "center", fontWeight: 600, fontSize: 14 }}>
        {formatMonth(month)}
      </span>
      <JIconButton label="Mes siguiente" onClick={() => shift(1)}>
        ›
      </JIconButton>
    </div>
  );
}

/**
 * Campo de fecha.
 *
 * Usa el `<input type="date">` nativo a propósito: Jelly no trae selector de
 * fecha y el del sistema es el que ya sabe usar cualquiera en su móvil.
 */
export function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      <input
        className="date-input"
        type="date"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
    </label>
  );
}

/** Envuelve un control de Jelly con una etiqueta visible encima. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field">
      <span className="field__label">{label}</span>
      {children}
    </div>
  );
}
