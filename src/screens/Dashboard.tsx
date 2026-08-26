/** Resumen: qué entra, qué sale y a quién debes. */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { JCard, JDivider } from "../ui/jelly";
import { MonthPicker, PageHeader, SectionTitle, Tile, EmptyState } from "../components/common";
import { MonthBars } from "../components/MonthBars";
import { BudgetList, CategoryBreakdown } from "../components/CategoryBreakdown";
import { useBudgetStatus, useReport } from "../lib/hooks";
import {
  useCategoriesById,
  useGroups,
  usePeopleById,
  useTransactions,
  useStore,
} from "../store/useStore";
import { currentMonth, formatMonth, monthRange } from "../lib/dates";
import { formatEur, formatEurSigned } from "../lib/money";
import { useAllGroupBalances } from "./groupBalances";

export function Dashboard() {
  const [month, setMonth] = useState(currentMonth());

  const transactions = useTransactions();
  const categoriesById = useCategoriesById();
  const budgets = useStore((state) => state.budgets);
  const groups = useGroups();
  const peopleById = usePeopleById();
  const myPersonId = useStore((state) => state.settings.myPersonId);

  const range = useMemo(() => monthRange(month), [month]);

  // Informe del mes seleccionado, para las cifras grandes y las categorías.
  const monthReport = useReport(transactions, { ...range, topExpenses: 5 });
  // Informe de los últimos doce meses, solo para la gráfica de barras.
  const trailing = useMemo(() => {
    const [year, monthNumber] = month.split("-").map(Number);
    const start = new Date(year, monthNumber - 12, 1);
    return {
      from: `${start.getFullYear()}-${`${start.getMonth() + 1}`.padStart(2, "0")}-01`,
      to: range.to,
    };
  }, [month, range.to]);
  const yearReport = useReport(transactions, trailing);

  const budgetRows = useBudgetStatus(transactions, budgets, month);
  const groupBalances = useAllGroupBalances();

  // Lo que te deben y lo que debes, sumando todos los grupos.
  const debts = useMemo(() => {
    let owedToMe = 0;
    let iOwe = 0;
    for (const balance of Object.values(groupBalances)) {
      if (balance > 0) owedToMe += balance;
      else iOwe += -balance;
    }
    return { owedToMe, iOwe };
  }, [groupBalances]);

  const hasAnything = transactions.length > 0 || groups.length > 0;

  return (
    <>
      <PageHeader
        title="Resumen"
        subtitle={formatMonth(month)}
        action={<MonthPicker month={month} onChange={setMonth} />}
      />

      {!hasAnything && (
        <JCard>
          <EmptyState
            emoji="👋"
            title="Aún no hay nada que resumir"
            hint="Importa un extracto del banco, apunta un movimiento a mano o crea un grupo para repartir gastos."
          />
        </JCard>
      )}

      {hasAnything && (
        <div className="stack--loose stack">
          <div className="tile-grid">
            <Tile
              label="Entra"
              value={formatEur(monthReport?.incomeCents ?? 0)}
              tone="positive"
            />
            <Tile
              label="Sale"
              value={formatEur(monthReport?.expenseCents ?? 0)}
              tone="negative"
            />
            <Tile
              label="Balance"
              value={formatEurSigned(monthReport?.netCents ?? 0)}
              tone={(monthReport?.netCents ?? 0) >= 0 ? "positive" : "negative"}
              hint={
                monthReport
                  ? `${monthReport.transactionCount} movimiento${monthReport.transactionCount === 1 ? "" : "s"}`
                  : undefined
              }
            />
            <Tile
              label="Media mensual"
              value={formatEur(yearReport?.avgMonthlyExpenseCents ?? 0)}
              hint="gasto, últimos 12 meses"
            />
          </div>

          {yearReport && yearReport.months.length > 1 && (
            <div className="tile">
              <div className="tile__label" style={{ marginBottom: 2 }}>
                Últimos 12 meses
              </div>
              <MonthBars months={yearReport.months} selected={month} onSelect={setMonth} />
            </div>
          )}

          {(debts.owedToMe > 0 || debts.iOwe > 0) && (
            <div>
              <SectionTitle>Deudas</SectionTitle>
              <div className="tile-grid">
                <Tile label="Te deben" value={formatEur(debts.owedToMe)} tone="positive" />
                <Tile label="Debes" value={formatEur(debts.iOwe)} tone="negative" />
              </div>
            </div>
          )}

          {groups.length > 0 && myPersonId && (
            <div>
              <SectionTitle>Por grupo</SectionTitle>
              <div className="list">
                {groups.map((group) => {
                  const balance = groupBalances[group.id] ?? 0;
                  return (
                    <Link key={group.id} to={`/grupos/${group.id}`} className="list__item">
                      <span className="list__emoji" aria-hidden="true">
                        {group.emoji}
                      </span>
                      <span className="list__body">
                        <span className="list__title">{group.name}</span>
                        <span className="list__meta">
                          {group.memberIds.length} persona
                          {group.memberIds.length === 1 ? "" : "s"}
                        </span>
                      </span>
                      <span
                        className={`amount ${balance > 0 ? "amount--positive" : balance < 0 ? "amount--negative" : "muted"}`}
                      >
                        {balance === 0 ? "En paz" : formatEurSigned(balance)}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {budgetRows.length > 0 && (
            <div>
              <SectionTitle>Presupuestos</SectionTitle>
              <BudgetList rows={budgetRows} categoriesById={categoriesById} month={month} />
            </div>
          )}

          <div>
            <SectionTitle>En qué se va</SectionTitle>
            <CategoryBreakdown
              rows={monthReport?.byCategory ?? []}
              categoriesById={categoriesById}
            />
          </div>

          {monthReport && monthReport.topExpenses.length > 0 && (
            <div>
              <SectionTitle>Gastos más grandes del mes</SectionTitle>
              <div className="list">
                {monthReport.topExpenses.map((expense) => (
                  <div className="list__item list__item--static" key={expense.id}>
                    <span className="list__emoji" aria-hidden="true">
                      {expense.categoryId
                        ? (categoriesById[expense.categoryId]?.emoji ?? "🏷️")
                        : "❓"}
                    </span>
                    <span className="list__body">
                      <span className="list__title truncate">
                        {expense.description || "Sin concepto"}
                      </span>
                      <span className="list__meta">{expense.date}</span>
                    </span>
                    <span className="amount amount--negative">
                      {formatEur(expense.amountCents)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <JDivider content="Pelafly" />
          <p className="small muted" style={{ textAlign: "center" }}>
            {Object.keys(peopleById).length} persona
            {Object.keys(peopleById).length === 1 ? "" : "s"} · {transactions.length} movimiento
            {transactions.length === 1 ? "" : "s"}
          </p>
        </div>
      )}
    </>
  );
}
