/**
 * Dinero en el frontend.
 *
 * Igual que en Rust, los importes se guardan como enteros de céntimos. Aquí
 * solo se formatea para mostrar y se interpreta lo que teclea el usuario.
 */

/** Importe en céntimos. Negativo = gasto. */
export type Cents = number;

const EUR = new Intl.NumberFormat("es-ES", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const EUR_NO_DECIMALS = new Intl.NumberFormat("es-ES", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

/** `123456` → `"1.234,56 €"`. */
export function formatEur(cents: Cents): string {
  return EUR.format(cents / 100);
}

/** Como `formatEur` pero sin decimales, para totales grandes en gráficas. */
export function formatEurShort(cents: Cents): string {
  return EUR_NO_DECIMALS.format(cents / 100);
}

/** Siempre con signo delante: útil para saldos donde el signo es el mensaje. */
export function formatEurSigned(cents: Cents): string {
  return cents > 0 ? `+${formatEur(cents)}` : formatEur(cents);
}

/** Valor absoluto formateado, para cuando el signo se explica con palabras. */
export function formatEurAbs(cents: Cents): string {
  return formatEur(Math.abs(cents));
}

/**
 * Interpreta lo que el usuario escribe en un campo de importe.
 *
 * Acepta coma o punto como decimal, porque en un móvil el teclado numérico da
 * uno o el otro según el sistema. Devuelve `null` si no hay un número válido.
 */
export function parseAmountInput(text: string): Cents | null {
  const trimmed = text.trim().replace(/[€\s]/g, "");
  if (trimmed === "") return null;

  const negative = trimmed.startsWith("-");
  const body = negative ? trimmed.slice(1) : trimmed;

  // Con los dos separadores presentes, el último es el decimal.
  const lastComma = body.lastIndexOf(",");
  const lastDot = body.lastIndexOf(".");
  let normalized: string;
  if (lastComma >= 0 && lastDot >= 0) {
    const decimalAt = Math.max(lastComma, lastDot);
    normalized =
      body.slice(0, decimalAt).replace(/[.,]/g, "") + "." + body.slice(decimalAt + 1);
  } else {
    normalized = body.replace(",", ".");
  }

  if (!/^\d*\.?\d*$/.test(normalized) || normalized === "." || normalized === "") return null;

  // Se redondea sobre el valor en céntimos para no arrastrar el error de coma
  // flotante de multiplicar por 100.
  const cents = Math.round(Number(normalized) * 100);
  if (!Number.isFinite(cents)) return null;
  return negative ? -cents : cents;
}

/** Céntimos → texto editable en un campo (`-4560` → `"45,60"`). */
export function centsToInput(cents: Cents): string {
  return (Math.abs(cents) / 100).toFixed(2).replace(".", ",");
}

/** Puntos básicos a porcentaje legible (`2550` → `"25,5%"`). */
export function formatBasisPoints(bp: number): string {
  return `${(bp / 100).toLocaleString("es-ES", { maximumFractionDigits: 1 })}%`;
}
