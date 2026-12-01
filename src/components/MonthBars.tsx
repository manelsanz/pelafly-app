/**
 * Gráfica de barras de ingresos y gastos por mes.
 *
 * Es SVG-less a propósito: son dos divs con altura en porcentaje. Para doce
 * barras no hace falta una librería de gráficas de 200 KB en una app móvil.
 */
import styles from "./MonthBars.module.css";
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
      <div className={styles.bars}>
        {months.map((month) => (
          <button
            key={month.month}
            type="button"
            className={styles.col}
            aria-current={month.month === selected}
            onClick={() => onSelect?.(month.month)}
            title={`${formatMonthShort(month.month)}: ${formatEurShort(month.incomeCents)} dentro, ${formatEurShort(month.expenseCents)} fuera`}
          >
            <span className={styles.barStack}>
              {/* La altura sale del dato, así que es lo único que va inline. */}
              <span
                className={`${styles.bar} ${styles.in}`}
                style={{ height: `${(month.incomeCents / peak) * 100}%` }}
              />
              <span
                className={`${styles.bar} ${styles.out}`}
                style={{ height: `${(month.expenseCents / peak) * 100}%` }}
              />
            </span>
            <span className={styles.label}>{formatMonthShort(month.month)}</span>
          </button>
        ))}
      </div>

      <div className={styles.legend}>
        <span>
          <span className={`${styles.dot} ${styles.dotIn}`} />
          Entra
        </span>
        <span>
          <span className={`${styles.dot} ${styles.dotOut}`} />
          Sale
        </span>
      </div>
    </div>
  );
}
