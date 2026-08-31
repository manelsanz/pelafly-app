/** Reparto del gasto por categoría, con barra de proporción. */
import { Block, Card } from "konsta/react";

import { formatBasisPoints, formatEur } from "../lib/money";
import { formatMonth } from "../lib/dates";
import type { CategorySummary } from "../lib/api";
import type { Category } from "../store/types";
import { Amount, Caption, EmptyState } from "./common";

export function CategoryBreakdown({
  rows,
  categoriesById,
}: {
  rows: CategorySummary[];
  categoriesById: Record<string, Category>;
}) {
  const withSpending = rows.filter((row) => row.expenseCents > 0);

  if (withSpending.length === 0) {
    return (
      <Block strong inset>
        <EmptyState emoji="🗂️" title="Sin gastos en este periodo" />
      </Block>
    );
  }

  return (
    <Card>
      {withSpending.map((row) => {
        const category = row.categoryId ? categoriesById[row.categoryId] : undefined;
        const name = category?.name ?? "Sin categoría";
        const emoji = category?.emoji ?? "❓";
        const variant = category?.variant ?? "platinum";
        return (
          <div className="cat-row" key={row.categoryId ?? "__none__"}>
            <div className="flex min-w-0 items-center gap-2">
              <span aria-hidden="true">{emoji}</span>
              <span className="truncate">{name}</span>
              <span className="text-xs opacity-60">{formatBasisPoints(row.shareBp)}</span>
            </div>
            <Amount>{formatEur(row.expenseCents)}</Amount>
            <div className="cat-row__track">
              <div
                className="cat-row__fill"
                style={{
                  // Un mínimo del 1% para que una categoría residual siga
                  // dejando una marca visible en vez de una barra vacía.
                  width: `${Math.max(row.shareBp / 100, 1)}%`,
                  background: `var(--cat-${variant})`,
                }}
              />
            </div>
          </div>
        );
      })}
    </Card>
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
      <Block strong inset>
        <EmptyState
          emoji="🎯"
          title="Sin presupuestos"
          hint="Pon un límite mensual a una categoría en Ajustes y aquí verás cómo va."
        />
      </Block>
    );
  }

  return (
    <Card>
      <Caption>{formatMonth(month)}</Caption>
      {rows.map((row) => {
        const category = categoriesById[row.categoryId];
        // La barra se corta al 100%: pasarse de largo no debe desbordar la caja,
        // el aviso lo da el color y el texto de "te has pasado".
        const width = Math.min(row.usedBp / 100, 100);
        const color = row.overBudget
          ? "var(--tone-negative)"
          : row.usedBp > 8000
            ? "var(--tone-warning)"
            : "var(--tone-positive)";
        return (
          <div className="cat-row" key={row.categoryId}>
            <div className="flex min-w-0 items-center gap-2">
              <span aria-hidden="true">{category?.emoji ?? "🏷️"}</span>
              <span className="truncate">{category?.name ?? "Categoría borrada"}</span>
            </div>
            <Amount>
              <span className="text-xs">
                {formatEur(row.spentCents)} / {formatEur(row.limitCents)}
              </span>
            </Amount>
            <div className="cat-row__track">
              <div className="cat-row__fill" style={{ width: `${width}%`, background: color }} />
            </div>
            <div className="col-span-full text-xs opacity-60">
              {row.overBudget
                ? `Te has pasado ${formatEur(-row.remainingCents)}`
                : `Te quedan ${formatEur(row.remainingCents)}`}
            </div>
          </div>
        );
      })}
    </Card>
  );
}
