/**
 * Modelo de dominio de Pelafly.
 *
 * Todas las entidades llevan `id` (UUID), `createdAt` y `updatedAt`, y las que
 * se pueden borrar llevan `deletedAt` en vez de desaparecer. Ahora mismo no
 * hace falta nada de eso: los datos viven solo en este dispositivo. Está desde
 * el principio porque el plan es sincronizar entre móviles, y añadir esos
 * campos después obligaría a migrar datos ya existentes.
 */
import type { Cents } from "../lib/money";
import type { ColumnMapping, SplitMode } from "../lib/api";

/** Marca de tiempo ISO completa (`2026-03-09T18:24:00.000Z`). */
export type Timestamp = string;

/** Fecha ISO sin hora (`2026-03-09`). */
export type IsoDate = string;

type Tracked = {
  id: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  /** Borrado lógico: se conserva para que la sincronización pueda propagarlo. */
  deletedAt?: Timestamp;
};

/* --------------------------------------------------------- gastos compartidos */

/** Alguien con quien compartes gastos. Puede no tener la app instalada. */
export type Person = Tracked & {
  name: string;
  emoji: string;
  /** Marca a la persona que usa esta instalación. Solo una la tiene. */
  isMe: boolean;
};

export type Group = Tracked & {
  name: string;
  emoji: string;
  memberIds: string[];
  /** Notas del grupo: "piso de Gracia", "viaje a Roma"... */
  note: string;
};

/** Quién adelantó el dinero de un gasto. */
export type Payment = { personId: string; amountCents: Cents };

/** Cuánto le toca a cada participante, según el modo de reparto. */
export type Share = { personId: string; value: number };

export type GroupExpense = Tracked & {
  groupId: string;
  description: string;
  amountCents: Cents;
  date: IsoDate;
  paidBy: Payment[];
  mode: SplitMode;
  shares: Share[];
  categoryId: string | null;
};

/** Un pago real entre dos personas para saldar deuda. */
export type Settlement = Tracked & {
  groupId: string;
  fromPersonId: string;
  toPersonId: string;
  amountCents: Cents;
  date: IsoDate;
  note: string;
};

/* ------------------------------------------------------- finanzas personales */

export type AccountKind = "bank" | "card" | "cash" | "savings";

export type Account = Tracked & {
  name: string;
  kind: AccountKind;
  emoji: string;
  /** Saldo inicial, para que el acumulado cuadre con el banco. */
  openingBalanceCents: Cents;
};

export type CategoryKind = "expense" | "income";

export type Category = Tracked & {
  name: string;
  emoji: string;
  kind: CategoryKind;
  /** Nombre de paleta de Jelly, para los gráficos y las etiquetas. */
  variant: "rose" | "amber" | "azure" | "mint" | "platinum" | "graphite";
};

export type TransactionSource = "manual" | "import";

export type Transaction = Tracked & {
  accountId: string;
  date: IsoDate;
  description: string;
  /** Negativo = gasto, positivo = ingreso. */
  amountCents: Cents;
  categoryId: string | null;
  notes: string;
  /** Fuera de los totales: traspasos entre cuentas propias, por ejemplo. */
  excluded: boolean;
  source: TransactionSource;
  /** Clave que da el importador, para no duplicar al reimportar un extracto. */
  dedupKey?: string;
};

/** Presupuesto mensual por categoría, en céntimos. */
export type BudgetMap = Record<string, Cents>;

/**
 * Un mapeo de columnas ya validado para un banco concreto.
 *
 * Se guarda para que la segunda importación del mismo banco no vuelva a pedir
 * que se confirmen las columnas.
 */
export type ImportProfile = Tracked & {
  name: string;
  mapping: ColumnMapping;
};

/* ------------------------------------------------------------------- ajustes */

export type Settings = {
  themeMode: "light" | "dark" | "auto";
  /**
   * Tema de Konsta. "auto" lo deduce de la plataforma (Android → material,
   * el resto → ios); los otros dos lo fuerzan desde Ajustes.
   */
  uiTheme: "auto" | "ios" | "material";
  accent: string;
  /** Persona que representa a quien usa la app. */
  myPersonId: string | null;
};
