/** Resumen: qué entra, qué sale y a quién debes. */
import { useMemo, useState } from "react";
import { Block, BlockFooter, Card, List, ListItem } from "konsta/react";

import {
  Amount,
  AppPage,
  Caption,
  EmptyState,
  MediaEmoji,
  MonthPicker,
  SectionTitle,
  Tile,
  TileGrid,
  toneOf,
} from "../components/common";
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
import { currentMonth, formatDate, monthRange } from "../lib/dates";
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
  const peopleCount = Object.keys(peopleById).length;

  if (!hasAnything) {
    return (
      <AppPage title="Resumen" subnavbar={<MonthPicker month={month} onChange={setMonth} />}>
        <Block strong inset>
          <EmptyState
            emoji="👋"
            title="Aún no hay nada que resumir"
            hint="Importa un extracto del banco, apunta un movimiento a mano o crea un grupo para repartir gastos."
          />
        </Block>
      </AppPage>
    );
  }

  return (
    <AppPage title="Resumen" subnavbar={<MonthPicker month={month} onChange={setMonth} />}>
      <TileGrid>
        <Tile label="Entra" value={formatEur(monthReport?.incomeCents ?? 0)} tone="positive" />
        <Tile label="Sale" value={formatEur(monthReport?.expenseCents ?? 0)} tone="negative" />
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
      </TileGrid>

      {yearReport && yearReport.months.length > 1 && (
        <Card>
          <Caption>Últimos 12 meses</Caption>
          <MonthBars months={yearReport.months} selected={month} onSelect={setMonth} />
        </Card>
      )}

      {(debts.owedToMe > 0 || debts.iOwe > 0) && (
        <>
          <SectionTitle>Deudas</SectionTitle>
          <TileGrid>
            <Tile label="Te deben" value={formatEur(debts.owedToMe)} tone="positive" />
            <Tile label="Debes" value={formatEur(debts.iOwe)} tone="negative" />
          </TileGrid>
        </>
      )}

      {groups.length > 0 && myPersonId && (
        <>
          <SectionTitle>Por grupo</SectionTitle>
          <List strong inset dividers>
            {groups.map((group) => {
              const balance = groupBalances[group.id] ?? 0;
              return (
                <ListItem
                  key={group.id}
                  link
                  // Con HashRouter un href normal navega igual que un <Link>, y
                  // encima la fila es un enlace de verdad: foco, teclado y
                  // "abrir en pestaña nueva" funcionan solos.
                  href={`#/grupos/${group.id}`}
                  title={group.name}
                  footer={`${group.memberIds.length} persona${group.memberIds.length === 1 ? "" : "s"}`}
                  after={
                    <Amount tone={toneOf(balance)}>
                      {balance === 0 ? "En paz" : formatEurSigned(balance)}
                    </Amount>
                  }
                  media={<MediaEmoji>{group.emoji}</MediaEmoji>}
                />
              );
            })}
          </List>
        </>
      )}

      {budgetRows.length > 0 && (
        <>
          <SectionTitle>Presupuestos</SectionTitle>
          <BudgetList rows={budgetRows} categoriesById={categoriesById} month={month} />
        </>
      )}

      <SectionTitle>En qué se va</SectionTitle>
      <CategoryBreakdown rows={monthReport?.byCategory ?? []} categoriesById={categoriesById} />

      {monthReport && monthReport.topExpenses.length > 0 && (
        <>
          <SectionTitle>Gastos más grandes del mes</SectionTitle>
          <List strong inset dividers>
            {monthReport.topExpenses.map((expense) => (
              <ListItem
                key={expense.id}
                title={expense.description || "Sin concepto"}
                footer={formatDate(expense.date)}
                after={<Amount tone="negative">{formatEur(expense.amountCents)}</Amount>}
                media={
                  <MediaEmoji>
                    {expense.categoryId
                      ? (categoriesById[expense.categoryId]?.emoji ?? "🏷️")
                      : "❓"}
                  </MediaEmoji>
                }
              />
            ))}
          </List>
        </>
      )}

      <BlockFooter className="justify-center">
        {peopleCount} persona{peopleCount === 1 ? "" : "s"} · {transactions.length} movimiento
        {transactions.length === 1 ? "" : "s"}
      </BlockFooter>
    </AppPage>
  );
}
