/**
 * Puente tipado con los comandos de Rust.
 *
 * Los tipos de este fichero son el espejo de las structs de `src-tauri/src`.
 * Si cambias una struct allí, cambia aquí: es el único sitio donde los dos
 * lados se tienen que poner de acuerdo.
 */
import { invoke } from "@tauri-apps/api/core";

import type { Cents } from "./money";

/* -------------------------------------------------- gastos de grupo (split.rs) */

export type SplitMode = "equal" | "exact" | "shares" | "percent";

export type SplitInput = {
  personId: string;
  /** Céntimos en `exact`, pesos en `shares`, centésimas de punto en `percent`. */
  value: number;
};

export type PaymentInput = { personId: string; amountCents: Cents };

export type ExpenseInput = {
  id: string;
  amountCents: Cents;
  paidBy: PaymentInput[];
  mode: SplitMode;
  splits: SplitInput[];
};

export type SettlementInput = {
  fromPersonId: string;
  toPersonId: string;
  amountCents: Cents;
};

export type PersonBalance = {
  personId: string;
  paidCents: Cents;
  owedCents: Cents;
  settledCents: Cents;
  /** Positivo: le deben. Negativo: debe. */
  netCents: Cents;
};

export type Transfer = {
  fromPersonId: string;
  toPersonId: string;
  amountCents: Cents;
};

export type SplitWarning = { expenseId: string; message: string };

export type GroupReport = {
  balances: PersonBalance[];
  /** Transferencias sugeridas para dejar el grupo a cero. */
  transfers: Transfer[];
  totalSpentCents: Cents;
  warnings: SplitWarning[];
};

/** Calcula saldos y liquidación de un grupo. */
export function computeGroup(
  memberIds: string[],
  expenses: ExpenseInput[],
  settlements: SettlementInput[],
): Promise<GroupReport> {
  return invoke("compute_group", { memberIds, expenses, settlements });
}

/* ------------------------------------------ importación bancaria (bank_import.rs) */

export type DecimalStyle = "comma" | "dot" | "auto";

export type ColumnMapping = {
  date: number | null;
  description: number | null;
  /** Columna de importe con signo. Alternativa a `debit`/`credit`. */
  amount: number | null;
  debit: number | null;
  credit: number | null;
  balance: number | null;
  /** Formato `chrono` explícito, o `null` para probar los habituales. */
  dateFormat: string | null;
  decimal: DecimalStyle;
  /** Filas de preámbulo antes de la cabecera. */
  skipRows: number;
  hasHeader: boolean;
  /** Para bancos que exportan los gastos en positivo. */
  invertSign: boolean;
  delimiter: string | null;
  encoding: string | null;
};

export type CsvSniff = {
  encoding: string;
  delimiter: string;
  /** Filas tal cual, incluido el preámbulo. */
  preview: string[][];
  /** Índice, dentro de `preview`, de la fila que parece la cabecera. */
  headerRow: number;
  totalRows: number;
  suggested: ColumnMapping;
};

export type ImportedTx = {
  row: number;
  /** ISO `YYYY-MM-DD`. */
  date: string;
  description: string;
  /** Negativo = gasto. */
  amountCents: Cents;
  balanceCents: Cents | null;
  /** Clave estable para no importar dos veces el mismo movimiento. */
  dedupKey: string;
};

export type RowError = { row: number; message: string; raw: string };

export type ImportResult = {
  transactions: ImportedTx[];
  errors: RowError[];
  skipped: number;
};

/** Inspecciona un fichero del banco y propone cómo leerlo. */
export function sniffBankFile(bytes: Uint8Array, encoding?: string): Promise<CsvSniff> {
  return invoke("sniff_bank_file", { bytes: Array.from(bytes), encoding: encoding ?? null });
}

/** Importa los movimientos aplicando el mapeo confirmado. */
export function importBankFile(
  bytes: Uint8Array,
  mapping: ColumnMapping,
): Promise<ImportResult> {
  return invoke("import_bank_file", { bytes: Array.from(bytes), mapping });
}

/* --------------------------------------------------- estadísticas (stats.rs) */

export type TxInput = {
  id: string;
  date: string;
  amountCents: Cents;
  categoryId: string | null;
  accountId: string | null;
  description: string;
  /** Traspasos entre cuentas propias y demás cosas que no son gasto real. */
  excluded: boolean;
};

export type ReportQuery = {
  from?: string | null;
  to?: string | null;
  accountIds?: string[] | null;
  categoryIds?: string[] | null;
  topExpenses?: number | null;
};

export type MonthSummary = {
  /** `YYYY-MM`. */
  month: string;
  incomeCents: Cents;
  /** Positivo. */
  expenseCents: Cents;
  netCents: Cents;
  count: number;
};

export type CategorySummary = {
  /** `null` = sin categorizar. */
  categoryId: string | null;
  incomeCents: Cents;
  expenseCents: Cents;
  count: number;
  /** Porcentaje del gasto total en puntos básicos. */
  shareBp: number;
};

export type TopExpense = {
  id: string;
  date: string;
  description: string;
  amountCents: Cents;
  categoryId: string | null;
};

export type PeriodReport = {
  /** Meses en orden, sin huecos: los meses sin gasto vienen a cero. */
  months: MonthSummary[];
  byCategory: CategorySummary[];
  incomeCents: Cents;
  expenseCents: Cents;
  netCents: Cents;
  avgMonthlyExpenseCents: Cents;
  topExpenses: TopExpense[];
  transactionCount: number;
  excludedCount: number;
};

export type Budget = { categoryId: string; limitCents: Cents };

export type BudgetStatus = {
  categoryId: string;
  limitCents: Cents;
  spentCents: Cents;
  /** Negativo si se ha pasado del presupuesto. */
  remainingCents: Cents;
  usedBp: number;
  overBudget: boolean;
};

/** Agrega movimientos por mes y por categoría. */
export function summarizeTransactions(
  transactions: TxInput[],
  query: ReportQuery = {},
): Promise<PeriodReport> {
  return invoke("summarize_transactions", { transactions, query });
}

/** Compara el gasto de un mes (`YYYY-MM`) con los presupuestos. */
export function budgetStatus(
  transactions: TxInput[],
  budgets: Budget[],
  month: string,
): Promise<BudgetStatus[]> {
  return invoke("budget_status", { transactions, budgets, month });
}
