/**
 * Hooks que puentean el estado de React con los cálculos de Rust.
 *
 * Todos siguen el mismo patrón: recalcular al cambiar las entradas y descartar
 * el resultado si llega cuando ya se ha pedido otro. Sin ese descarte, mover
 * rápido el selector de mes puede dejar en pantalla el informe de un mes
 * anterior porque su respuesta llegó más tarde.
 */
import { useEffect, useMemo, useState } from "react";

import {
  budgetStatus,
  computeGroup,
  summarizeTransactions,
  type Budget,
  type BudgetStatus,
  type ExpenseInput,
  type GroupReport,
  type PeriodReport,
  type ReportQuery,
  type SettlementInput,
  type TxInput,
} from "./api";
import type { GroupExpense, Settlement, Transaction } from "../store/types";

/** Pasa un movimiento del store al formato que espera Rust. */
export function toTxInput(transaction: Transaction): TxInput {
  return {
    id: transaction.id,
    date: transaction.date,
    amountCents: transaction.amountCents,
    categoryId: transaction.categoryId,
    accountId: transaction.accountId,
    description: transaction.description,
    excluded: transaction.excluded,
  };
}

/** Pasa un gasto de grupo del store al formato que espera Rust. */
export function toExpenseInput(expense: GroupExpense): ExpenseInput {
  return {
    id: expense.id,
    amountCents: expense.amountCents,
    paidBy: expense.paidBy,
    mode: expense.mode,
    splits: expense.shares,
  };
}

/** Pasa una liquidación del store al formato que espera Rust. */
export function toSettlementInput(settlement: Settlement): SettlementInput {
  return {
    fromPersonId: settlement.fromPersonId,
    toPersonId: settlement.toPersonId,
    amountCents: settlement.amountCents,
  };
}

/** Informe de un periodo a partir de los movimientos personales. */
export function useReport(transactions: Transaction[], query: ReportQuery): PeriodReport | null {
  const [report, setReport] = useState<PeriodReport | null>(null);

  // La consulta se serializa para comparar por valor: un objeto literal nuevo
  // en cada render dispararía el efecto siempre.
  const queryKey = JSON.stringify(query);
  const inputs = useMemo(() => transactions.map(toTxInput), [transactions]);

  useEffect(() => {
    let current = true;
    summarizeTransactions(inputs, JSON.parse(queryKey) as ReportQuery)
      .then((result) => {
        if (current) setReport(result);
      })
      .catch((error) => console.error("No se pudo calcular el informe", error));
    return () => {
      current = false;
    };
  }, [inputs, queryKey]);

  return report;
}

/** Estado de los presupuestos de un mes (`YYYY-MM`). */
export function useBudgetStatus(
  transactions: Transaction[],
  budgets: Record<string, number>,
  month: string,
): BudgetStatus[] {
  const [rows, setRows] = useState<BudgetStatus[]>([]);

  const inputs = useMemo(() => transactions.map(toTxInput), [transactions]);
  const list = useMemo<Budget[]>(
    () => Object.entries(budgets).map(([categoryId, limitCents]) => ({ categoryId, limitCents })),
    [budgets],
  );

  useEffect(() => {
    if (list.length === 0) {
      setRows([]);
      return;
    }
    let current = true;
    budgetStatus(inputs, list, month)
      .then((result) => {
        if (current) setRows(result);
      })
      .catch((error) => console.error("No se pudo calcular el presupuesto", error));
    return () => {
      current = false;
    };
  }, [inputs, list, month]);

  return rows;
}

/** Saldos y transferencias sugeridas de un grupo. */
export function useGroupReport(
  memberIds: string[],
  expenses: GroupExpense[],
  settlements: Settlement[],
): GroupReport | null {
  const [report, setReport] = useState<GroupReport | null>(null);

  const memberKey = memberIds.join(",");
  const expenseInputs = useMemo(() => expenses.map(toExpenseInput), [expenses]);
  const settlementInputs = useMemo(() => settlements.map(toSettlementInput), [settlements]);

  useEffect(() => {
    let current = true;
    computeGroup(memberKey === "" ? [] : memberKey.split(","), expenseInputs, settlementInputs)
      .then((result) => {
        if (current) setReport(result);
      })
      .catch((error) => console.error("No se pudo calcular el grupo", error));
    return () => {
      current = false;
    };
  }, [memberKey, expenseInputs, settlementInputs]);

  return report;
}
