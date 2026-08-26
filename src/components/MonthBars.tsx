/**
 * Gráfica de barras de ingresos y gastos por mes.
 *
 * Es SVG-less a propósito: son dos divs con altura en porcentaje. Para doce
 * barras no hace falta una librería de gráficas de 200 KB en una app móvil.
 */
import { formatMonthShort } from "../lib/dates";
import { formatEurShort } from "../lib/money";
import type { MonthSummary } from "../lib/api";

export function MonthBars({
  months,
  selected,
  onSelect,
}: {
  months: MonthSummary[];
  selected?: string;
  onSelect?: (month: string) => void;
}) {
  if (months.length === 0) return null;

  // La escala la fija el mes más alto entre ingresos y gastos, de modo que las
  // dos series sean comparables entre sí y no cada una con su propio máximo.
  const peak = Math.max(
    1,
    ...months.map((m) => Math.max(m.incomeCents, m.expenseCents)),
  );

  return (
    <div>
      <div className="bars">
        {months.map((month) => (
          <button
            key={month.month}
            type="button"
            className="bars__col"
            aria-current={month.month === selected}
            onClick={() => onSelect?.(month.month)}
            title={`${formatMonthShort(month.month)}: ${formatEurShort(month.incomeCents)} dentro, ${formatEurShort(month.expenseCents)} fuera`}
          >
            <span className="bars__stack">
              <span
                className="bars__bar bars__bar--in"
                style={{ height: `${(month.incomeCents / peak) * 100}%` }}
              />
              <span
                className="bars__bar bars__bar--out"
                style={{ height: `${(month.expenseCents / peak) * 100}%` }}
              />
            </span>
            <span className="bars__label">{formatMonthShort(month.month)}</span>
          </button>
        ))}
      </div>

      <div className="legend" style={{ marginTop: 6 }}>
        <span>
          <span
            className="legend__dot"
            style={{ background: "var(--jelly-color-background-mint)" }}
          />
          Entra
        </span>
        <span>
          <span
            className="legend__dot"
            style={{ background: "var(--jelly-color-background-rose)" }}
          />
          Sale
        </span>
      </div>
    </div>
  );
}
