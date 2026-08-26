/**
 * Fechas como cadenas ISO `YYYY-MM-DD`.
 *
 * Se evita `Date` para representar días: un `Date` es un instante con zona
 * horaria, y "el gasto del 1 de marzo" no lo es. Guardarlo como texto quita de
 * encima los desfases de un día al cruzar medianoche o cambiar de huso.
 */

/** Hoy, en hora local, como `YYYY-MM-DD`. */
export function today(): string {
  const now = new Date();
  const month = `${now.getMonth() + 1}`.padStart(2, "0");
  const day = `${now.getDate()}`.padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/** `"2026-03"` a partir de una fecha ISO. */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

/** El mes actual como `YYYY-MM`. */
export function currentMonth(): string {
  return monthOf(today());
}

/** El año actual como `YYYY`. */
export function currentYear(): string {
  return today().slice(0, 4);
}

const MONTH_NAMES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

/** `"2026-03"` → `"marzo 2026"`. */
export function formatMonth(month: string): string {
  const [year, monthNumber] = month.split("-");
  const name = MONTH_NAMES[Number(monthNumber) - 1] ?? month;
  return `${name} ${year}`;
}

/** `"2026-03"` → `"mar"`, para ejes de gráficas donde no cabe más. */
export function formatMonthShort(month: string): string {
  const monthNumber = Number(month.split("-")[1]);
  return (MONTH_NAMES[monthNumber - 1] ?? "").slice(0, 3);
}

/** `"2026-03-09"` → `"9 mar 2026"`. */
export function formatDate(date: string): string {
  const [year, month, day] = date.split("-");
  const name = (MONTH_NAMES[Number(month) - 1] ?? "").slice(0, 3);
  return `${Number(day)} ${name} ${year}`;
}

/** Primer y último día de un mes `YYYY-MM`, como fechas ISO. */
export function monthRange(month: string): { from: string; to: string } {
  const [year, monthNumber] = month.split("-").map(Number);
  const lastDay = new Date(year, monthNumber, 0).getDate();
  return { from: `${month}-01`, to: `${month}-${`${lastDay}`.padStart(2, "0")}` };
}

/** Primer y último día de un año `YYYY`. */
export function yearRange(year: string): { from: string; to: string } {
  return { from: `${year}-01-01`, to: `${year}-12-31` };
}
