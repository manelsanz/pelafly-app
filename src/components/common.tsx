/**
 * Piezas de UI que se repiten en varias pantallas.
 *
 * Todas se apoyan en primitivas de Konsta (`Page`, `Navbar`, `Block`, `Card`,
 * `List`) en vez de en CSS propio, para que el tema iOS y el Material salgan
 * bien sin mantener dos hojas de estilo en paralelo.
 */
import { useState, type ReactNode } from "react";
import {
  Block,
  BlockTitle,
  Card,
  Link,
  List,
  ListInput,
  ListItem,
  Navbar,
  Page,
  Popup,
} from "konsta/react";

import { IconChevronLeft, IconChevronRight } from "../ui/icons";
import { currentMonth, formatMonth } from "../lib/dates";

/**
 * Colores de botón destructivo: Konsta no trae variante "roja", se pasa por
 * su prop `colors`. Los hex están escritos a mano porque `colors` espera
 * clases de Tailwind y `bg-negative` cambia con el modo oscuro, que aquí no
 * interesa: un botón de borrar debe verse igual de rojo en los dos.
 */
export const DANGER_COLORS = {
  fillBgIos: "bg-[#d1425c] active:bg-[#b23450]",
  fillTextIos: "text-white",
  fillBgMaterial: "bg-[#d1425c] dark:bg-[#d1425c]",
  fillTextMaterial: "text-white",
};

/**
 * Shell de una pantalla: la `Page` con scroll, el `Navbar` de título grande y
 * el contenido centrado.
 *
 * El `Navbar` tiene que ser hijo directo de la `Page` porque Konsta engancha
 * el efecto de colapso del título al scroll de su nodo padre. Por eso el
 * ancho máximo lo pone el div de dentro y no un contenedor por fuera.
 *
 * No hay prop de subtítulo a propósito: con `large`, Konsta solo pinta el
 * subtítulo en la barra pequeña, que está invisible hasta que se hace scroll.
 * Lo que haya que contar va en el contenido o en `subnavbar`.
 */
export function AppPage({
  title,
  left,
  right,
  subnavbar,
  children,
}: {
  title: string;
  left?: ReactNode;
  right?: ReactNode;
  subnavbar?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Page className="page-with-tabbar">
      <Navbar large title={title} left={left} right={right} subnavbar={subnavbar} />
      <div className="page-content">{children}</div>
    </Page>
  );
}

/**
 * Shell de un popup a pantalla completa: la `Page` con scroll, el `Navbar` con
 * el título y el botón de cerrar, y el contenido centrado.
 *
 * El `pb-safe` es para el indicador de inicio del iPhone: sin él, el último
 * botón del formulario queda justo debajo de la franja que no se puede tocar.
 */
export function PopupPage({
  opened,
  title,
  onClose,
  children,
}: {
  opened: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Popup opened={opened} onBackdropClick={onClose}>
      <Page className="pb-safe">
        <Navbar title={title} right={<Link onClick={onClose}>Cerrar</Link>} />
        <div className="page-content">{children}</div>
      </Page>
    </Popup>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <BlockTitle>{children}</BlockTitle>;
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
    <div className="px-4 py-9 text-center">
      <span className="mb-2.5 block text-4xl" aria-hidden="true">
        {emoji}
      </span>
      <strong>{title}</strong>
      {hint && <p className="mt-1.5 text-xs opacity-60">{hint}</p>}
    </div>
  );
}

/** Chapa con el emoji de una categoría, cuenta o grupo, para el hueco `media`. */
export function MediaEmoji({ children }: { children: ReactNode }) {
  return (
    <span className="media-emoji" aria-hidden="true">
      {children}
    </span>
  );
}

export type Tone = "positive" | "negative" | "muted";

/** El tono que le toca a un importe según a favor de quién juegue. */
export function toneOf(cents: number): Tone {
  if (cents > 0) return "positive";
  if (cents < 0) return "negative";
  return "muted";
}

const TONE_CLASS: Record<Tone, string> = {
  positive: "text-positive",
  negative: "text-negative",
  muted: "opacity-55",
};

/**
 * Un importe.
 *
 * Las cifras van tabulares para que las columnas de números no bailen al
 * cambiar de fila, y sin partir en dos líneas.
 */
export function Amount({ tone, children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={`tabular-nums whitespace-nowrap ${tone ? TONE_CLASS[tone] : ""}`}>
      {children}
    </span>
  );
}

/** Rótulo pequeño de una tarjeta o de una cifra. */
export function Caption({ children }: { children: ReactNode }) {
  return <div className="mb-1 text-xs opacity-60">{children}</div>;
}

/** Una cifra suelta dentro de un `TileGrid`: etiqueta arriba, valor debajo. */
export function Tile({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: Tone;
}) {
  return (
    <div>
      <Caption>{label}</Caption>
      <div className="text-[22px] font-bold tracking-tight">
        <Amount tone={tone}>{value}</Amount>
      </div>
      {hint && <div className="mt-1 text-[11px] opacity-60">{hint}</div>}
    </div>
  );
}

/**
 * Rejilla de cifras dentro de una sola tarjeta.
 *
 * Una tarjeta por cifra dejaba cuatro cajas pequeñas peleándose por el ancho;
 * agrupadas se leen como lo que son, el mismo mes visto de cuatro maneras.
 */
export function TileGrid({ cols = 2, children }: { cols?: 2 | 3; children: ReactNode }) {
  return (
    <Card>
      <div className={`grid gap-4 ${cols === 3 ? "grid-cols-3" : "grid-cols-2"}`}>{children}</div>
    </Card>
  );
}

const ALERT_TONE_CLASS = {
  info: "",
  success: "bg-positive/12 text-positive",
  warning: "bg-warning/12 text-warning",
};

/** Aviso contextual con tono. */
export function Alert({
  tone = "info",
  children,
}: {
  tone?: "info" | "success" | "warning";
  children: ReactNode;
}) {
  return (
    <Block strong inset className={`leading-relaxed ${ALERT_TONE_CLASS[tone]}`}>
      {children}
    </Block>
  );
}

/**
 * Navegación mes a mes. `month` es `YYYY-MM`.
 *
 * Las flechas son botones con fondo propio y área de toque de 44px: como
 * chevrones de texto sueltos casi no se veían y había que apuntar para darles.
 * El mes es a su vez el botón de "volver a hoy", que aparece solo cuando hace
 * falta, para no tener que dar seis toques de vuelta tras curiosear atrás.
 */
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

  const isCurrent = month === currentMonth();

  return (
    <div className="month-nav">
      <button
        type="button"
        className="month-nav__arrow"
        onClick={() => shift(-1)}
        aria-label="Mes anterior"
      >
        <IconChevronLeft width={20} height={20} />
      </button>

      <button
        type="button"
        className="month-nav__label"
        onClick={() => onChange(currentMonth())}
        disabled={isCurrent}
        aria-label={isCurrent ? undefined : "Volver al mes actual"}
      >
        {formatMonth(month)}
        {/* Siempre presente aunque esté vacío: si apareciera y desapareciera,
            el nombre del mes daría un salto vertical al cambiar de mes. */}
        <span className="month-nav__today">{isCurrent ? "" : "Hoy"}</span>
      </button>

      <button
        type="button"
        className="month-nav__arrow"
        onClick={() => shift(1)}
        aria-label="Mes siguiente"
      >
        <IconChevronRight width={20} height={20} />
      </button>
    </div>
  );
}

/**
 * Campo de fecha.
 *
 * Usa el `<input type="date">` nativo a propósito: el del sistema es el que ya
 * sabe usar cualquiera en su móvil y Konsta no trae selector de fecha. Va como
 * un `ListInput` normal para que herede el estilo del resto del formulario.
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
    <ListInput
      label={label}
      type="date"
      value={value}
      onChange={(event: React.ChangeEvent<HTMLInputElement>) => onChange(event.currentTarget.value)}
    />
  );
}

/**
 * Sección plegable.
 *
 * La cabecera es una fila de lista y el contenido va suelto debajo en vez de
 * dentro: lo que se pliega ya son `List` completas, y anidarlas dentro de un
 * `<li>` daría una lista dentro de otra sin venir a cuento.
 */
export function Collapsible({ header, children }: { header: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <List strong inset>
        <ListItem
          link
          chevron={false}
          title={header}
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
          after={
            <span
              aria-hidden="true"
              className={`transition-transform duration-150 ${open ? "rotate-90" : ""}`}
            >
              ›
            </span>
          }
        />
      </List>
      {open && children}
    </>
  );
}
