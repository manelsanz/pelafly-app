/** Reparto del gasto por categoría, con barra de proporción. */
import styles from "./CategoryBreakdown.module.css";
import { formatBasisPoints, formatEur } from "../lib/money";
import { formatMonth } from "../lib/dates";
import type { CategorySummary } from "../lib/api";
import type { Category } from "../store/types";
import { EmptyState } from "./common";

export function CategoryBreakdown({
  rows,
  categoriesById,
}: {
  rows: CategorySummary[];
  categoriesById: Record<string, Category>;
}) {
  const withSpending = rows.filter((row) => row.expenseCents > 0);

  if (withSpending.length === 0) {
    return <EmptyState emoji="🗂️" title="Sin gastos en este periodo" />;
  }

  return (
    <div className="tile">
      {withSpending.map((row) => {
        const category = row.categoryId ? categoriesById[row.categoryId] : undefined;
        const name = category?.name ?? "Sin categoría";
        const emoji = category?.emoji ?? "❓";
        const variant = category?.variant ?? "platinum";
        return (
          <div className={styles.catRow} key={row.categoryId ?? "__none__"}>
            <div className={styles.head}>
              <span aria-hidden="true">{emoji}</span>
              <span className="truncate">{name}</span>
              <span className="small muted">{formatBasisPoints(row.shareBp)}</span>
            </div>
            <div className="amount">{formatEur(row.expenseCents)}</div>
            <div className={styles.track}>
              {/* Ancho y color salen del dato: cuánto se ha gastado y con qué
                  color va pintada la categoría. */}
              <div
                className={styles.fill}
                style={{
                  width: `${Math.max(row.shareBp / 100, 1)}%`,
                  background: `var(--jelly-color-background-${variant})`,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Presupuestos del mes, del más apurado al menos. */
export function BudgetList({
  rows,
  categoriesById,
  month,
}: {
  rows: {
    categoryId: string;
    limitCents: number;
    spentCents: number;
    remainingCents: number;
    usedBp: number;
    overBudget: boolean;
  }[];
  categoriesById: Record<string, Category>;
  month: string;
}) {
  if (rows.length === 0) {
    return (
      <EmptyState
        emoji="🎯"
        title="Sin presupuestos"
        hint="Pon un límite mensual a una categoría en Ajustes y aquí verás cómo va."
      />
    );
  }

  return (
    <div className="tile">
      <div className={`small muted ${styles.month}`}>
        {formatMonth(month)}
      </div>
      {rows.map((row) => {
        const category = categoriesById[row.categoryId];
        // La barra se corta al 100%: pasarse de largo no debe desbordar la caja,
        // el aviso lo da el color y el texto de "te has pasado".
        const width = Math.min(row.usedBp / 100, 100);
        const color = row.overBudget
          ? "var(--jelly-color-background-rose)"
          : row.usedBp > 8000
            ? "var(--jelly-color-background-amber)"
            : "var(--jelly-color-background-mint)";
        return (
          <div className={styles.catRow} key={row.categoryId}>
            <div className={styles.head}>
              <span aria-hidden="true">{category?.emoji ?? "🏷️"}</span>
              <span className="truncate">{category?.name ?? "Categoría borrada"}</span>
            </div>
            <div className="amount small">
              {formatEur(row.spentCents)} / {formatEur(row.limitCents)}
            </div>
            <div className={styles.track}>
              <div className={styles.fill} style={{ width: `${width}%`, background: color }} />
            </div>
            <div className={`small muted ${styles.note}`}>
              {row.overBudget
                ? `Te has pasado ${formatEur(-row.remainingCents)}`
                : `Te quedan ${formatEur(row.remainingCents)}`}
            </div>
          </div>
        );
      })}
    </div>
  );
}
