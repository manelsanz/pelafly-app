/**
 * Estado de la app.
 *
 * De momento no hay base de datos: los datos viven en este store. Está escrito
 * como si los tuviera que leer una capa de persistencia, para que meter SQLite
 * más adelante sea sustituir el middleware y no reescribir las pantallas:
 *
 *  - las entidades son mapas por id, no arrays anidados,
 *  - las mutaciones son acciones pequeñas y explícitas,
 *  - los cálculos (saldos, informes) no están aquí, están en Rust.
 */
import { useMemo } from "react";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { useShallow } from "zustand/react/shallow";

import { newId } from "../lib/id";
import { today } from "../lib/dates";
import type { Cents } from "../lib/money";
import type { ColumnMapping, SplitMode } from "../lib/api";
import type {
  Account,
  BudgetMap,
  Category,
  Group,
  GroupExpense,
  ImportProfile,
  IsoDate,
  Payment,
  Person,
  Settings,
  Settlement,
  Share,
  Transaction,
} from "./types";

/**
 * Guardar el estado en `localStorage` entre arranques.
 *
 * No es una base de datos, es una línea de middleware, pero sin esto cada
 * recarga de la app borra todo y no hay forma de probarla. Ponlo en `false`
 * para volver a estado puramente en memoria.
 */
const PERSIST = true;

/** Sube al cambiar la forma del estado, para invalidar lo guardado. */
const STORAGE_VERSION = 1;

type Collection<T> = Record<string, T>;

type State = {
  people: Collection<Person>;
  groups: Collection<Group>;
  expenses: Collection<GroupExpense>;
  settlements: Collection<Settlement>;
  accounts: Collection<Account>;
  categories: Collection<Category>;
  transactions: Collection<Transaction>;
  budgets: BudgetMap;
  importProfiles: Collection<ImportProfile>;
  settings: Settings;
};

type Actions = {
  /* personas */
  addPerson: (input: { name: string; emoji?: string; isMe?: boolean }) => Person;
  updatePerson: (id: string, patch: Partial<Pick<Person, "name" | "emoji">>) => void;
  removePerson: (id: string) => void;

  /* grupos */
  addGroup: (input: { name: string; emoji?: string; memberIds?: string[]; note?: string }) => Group;
  updateGroup: (id: string, patch: Partial<Pick<Group, "name" | "emoji" | "note" | "memberIds">>) => void;
  removeGroup: (id: string) => void;

  /* gastos de grupo */
  addExpense: (input: {
    groupId: string;
    description: string;
    amountCents: Cents;
    date?: IsoDate;
    paidBy: Payment[];
    mode: SplitMode;
    shares: Share[];
    categoryId?: string | null;
  }) => GroupExpense;
  updateExpense: (id: string, patch: Partial<Omit<GroupExpense, "id" | "createdAt" | "groupId">>) => void;
  removeExpense: (id: string) => void;

  /* liquidaciones */
  addSettlement: (input: {
    groupId: string;
    fromPersonId: string;
    toPersonId: string;
    amountCents: Cents;
    date?: IsoDate;
    note?: string;
  }) => Settlement;
  removeSettlement: (id: string) => void;

  /* cuentas y categorías */
  addAccount: (input: { name: string; kind: Account["kind"]; emoji?: string; openingBalanceCents?: Cents }) => Account;
  updateAccount: (id: string, patch: Partial<Pick<Account, "name" | "kind" | "emoji" | "openingBalanceCents">>) => void;
  removeAccount: (id: string) => void;
  addCategory: (input: { name: string; kind: Category["kind"]; emoji?: string; variant?: Category["variant"] }) => Category;
  updateCategory: (id: string, patch: Partial<Pick<Category, "name" | "emoji" | "variant">>) => void;
  removeCategory: (id: string) => void;

  /* movimientos personales */
  addTransaction: (input: {
    accountId: string;
    date: IsoDate;
    description: string;
    amountCents: Cents;
    categoryId?: string | null;
    notes?: string;
    excluded?: boolean;
    source?: Transaction["source"];
    dedupKey?: string;
  }) => Transaction;
  updateTransaction: (id: string, patch: Partial<Omit<Transaction, "id" | "createdAt">>) => void;
  removeTransaction: (id: string) => void;
  /** Alta masiva desde un extracto. Devuelve cuántos se han añadido y cuántos ya estaban. */
  importTransactions: (
    accountId: string,
    rows: { date: IsoDate; description: string; amountCents: Cents; dedupKey: string }[],
    categoryId?: string | null,
  ) => { added: number; duplicates: number };

  /* presupuestos y perfiles */
  setBudget: (categoryId: string, limitCents: Cents | null) => void;
  saveImportProfile: (name: string, mapping: ColumnMapping) => ImportProfile;
  removeImportProfile: (id: string) => void;

  /* ajustes */
  updateSettings: (patch: Partial<Settings>) => void;

  /* utilidades */
  loadDemoData: () => void;
  resetAll: () => void;
};

export type Store = State & Actions;

const now = () => new Date().toISOString();

/** Campos de trazabilidad de una entidad nueva. */
function track() {
  const stamp = now();
  return { id: newId(), createdAt: stamp, updatedAt: stamp };
}

/**
 * Categorías con las que arranca la app.
 *
 * Sin categorías por defecto la primera importación deja todos los movimientos
 * sin clasificar y no hay nada que mirar.
 */
function seedCategories(): Collection<Category> {
  const defaults: [string, string, Category["kind"], Category["variant"]][] = [
    ["Supermercado", "🛒", "expense", "mint"],
    ["Restaurantes", "🍽️", "expense", "amber"],
    ["Transporte", "🚇", "expense", "azure"],
    ["Vivienda", "🏠", "expense", "graphite"],
    ["Suministros", "💡", "expense", "amber"],
    ["Ocio", "🎬", "expense", "rose"],
    ["Salud", "⚕️", "expense", "mint"],
    ["Compras", "🛍️", "expense", "rose"],
    ["Viajes", "✈️", "expense", "azure"],
    ["Suscripciones", "📺", "expense", "platinum"],
    ["Otros gastos", "📦", "expense", "platinum"],
    ["Nómina", "💼", "income", "mint"],
    ["Otros ingresos", "💰", "income", "mint"],
  ];
  const out: Collection<Category> = {};
  for (const [name, emoji, kind, variant] of defaults) {
    const category: Category = { ...track(), name, emoji, kind, variant };
    out[category.id] = category;
  }
  return out;
}

function initialState(): State {
  const me: Person = { ...track(), name: "Yo", emoji: "🙂", isMe: true };
  const account: Account = {
    ...track(),
    name: "Cuenta principal",
    kind: "bank",
    emoji: "🏦",
    openingBalanceCents: 0,
  };
  return {
    people: { [me.id]: me },
    groups: {},
    expenses: {},
    settlements: {},
    accounts: { [account.id]: account },
    categories: seedCategories(),
    transactions: {},
    budgets: {},
    importProfiles: {},
    settings: { themeMode: "auto", uiTheme: "auto", accent: "mint", myPersonId: me.id },
  };
}

/** Marca una entidad como borrada sin sacarla del mapa. */
function softDelete<T extends { deletedAt?: string; updatedAt: string }>(
  collection: Collection<T>,
  id: string,
): Collection<T> {
  const current = collection[id];
  if (!current) return collection;
  const stamp = now();
  return { ...collection, [id]: { ...current, deletedAt: stamp, updatedAt: stamp } };
}

/**
 * Aplica un parche y actualiza `updatedAt`.
 *
 * `NoInfer` en el parche es necesario: si no, TypeScript intenta deducir `T`
 * también del parche, que es un `Partial` de unas pocas claves, y acaba
 * quedándose con ese tipo en vez de con el de la colección.
 */
function patchEntity<T extends { updatedAt: string }>(
  collection: Collection<T>,
  id: string,
  patch: Partial<NoInfer<T>>,
): Collection<T> {
  const current = collection[id];
  if (!current) return collection;
  return { ...collection, [id]: { ...current, ...patch, updatedAt: now() } };
}

const creator = (
  set: (fn: (state: Store) => Partial<Store>) => void,
  get: () => Store,
): Store => ({
  ...initialState(),

  /* ------------------------------------------------------------- personas */

  addPerson: ({ name, emoji = "🙂", isMe = false }) => {
    const person: Person = { ...track(), name, emoji, isMe };
    set((state) => ({ people: { ...state.people, [person.id]: person } }));
    return person;
  },

  updatePerson: (id, patch) => set((state) => ({ people: patchEntity(state.people, id, patch) })),

  removePerson: (id) =>
    set((state) => ({
      people: softDelete(state.people, id),
      // Fuera de los grupos, pero sus gastos se conservan: borrarlos
      // descuadraría los saldos de los demás.
      groups: Object.fromEntries(
        Object.entries(state.groups).map(([groupId, group]) => [
          groupId,
          group.memberIds.includes(id)
            ? { ...group, memberIds: group.memberIds.filter((m) => m !== id), updatedAt: now() }
            : group,
        ]),
      ),
    })),

  /* --------------------------------------------------------------- grupos */

  addGroup: ({ name, emoji = "👥", memberIds = [], note = "" }) => {
    const myId = get().settings.myPersonId;
    // Quien usa la app siempre está en sus propios grupos.
    const members = myId && !memberIds.includes(myId) ? [myId, ...memberIds] : memberIds;
    const group: Group = { ...track(), name, emoji, memberIds: members, note };
    set((state) => ({ groups: { ...state.groups, [group.id]: group } }));
    return group;
  },

  updateGroup: (id, patch) => set((state) => ({ groups: patchEntity(state.groups, id, patch) })),

  removeGroup: (id) => set((state) => ({ groups: softDelete(state.groups, id) })),

  /* ------------------------------------------------------ gastos de grupo */

  addExpense: ({ groupId, description, amountCents, date = today(), paidBy, mode, shares, categoryId = null }) => {
    const expense: GroupExpense = {
      ...track(),
      groupId,
      description,
      amountCents,
      date,
      paidBy,
      mode,
      shares,
      categoryId,
    };
    set((state) => ({ expenses: { ...state.expenses, [expense.id]: expense } }));
    return expense;
  },

  updateExpense: (id, patch) => set((state) => ({ expenses: patchEntity(state.expenses, id, patch) })),

  removeExpense: (id) => set((state) => ({ expenses: softDelete(state.expenses, id) })),

  /* -------------------------------------------------------- liquidaciones */

  addSettlement: ({ groupId, fromPersonId, toPersonId, amountCents, date = today(), note = "" }) => {
    const settlement: Settlement = {
      ...track(),
      groupId,
      fromPersonId,
      toPersonId,
      amountCents,
      date,
      note,
    };
    set((state) => ({ settlements: { ...state.settlements, [settlement.id]: settlement } }));
    return settlement;
  },

  removeSettlement: (id) => set((state) => ({ settlements: softDelete(state.settlements, id) })),

  /* --------------------------------------------------- cuentas/categorías */

  addAccount: ({ name, kind, emoji = "🏦", openingBalanceCents = 0 }) => {
    const account: Account = { ...track(), name, kind, emoji, openingBalanceCents };
    set((state) => ({ accounts: { ...state.accounts, [account.id]: account } }));
    return account;
  },

  updateAccount: (id, patch) => set((state) => ({ accounts: patchEntity(state.accounts, id, patch) })),

  removeAccount: (id) => set((state) => ({ accounts: softDelete(state.accounts, id) })),

  addCategory: ({ name, kind, emoji = "🏷️", variant = "platinum" }) => {
    const category: Category = { ...track(), name, emoji, kind, variant };
    set((state) => ({ categories: { ...state.categories, [category.id]: category } }));
    return category;
  },

  updateCategory: (id, patch) => set((state) => ({ categories: patchEntity(state.categories, id, patch) })),

  removeCategory: (id) =>
    set((state) => ({
      categories: softDelete(state.categories, id),
      // Los movimientos se quedan, pero sin categoría: perder el movimiento
      // por borrar su etiqueta sería mucho peor que quedarse sin clasificar.
      transactions: Object.fromEntries(
        Object.entries(state.transactions).map(([txId, tx]) => [
          txId,
          tx.categoryId === id ? { ...tx, categoryId: null, updatedAt: now() } : tx,
        ]),
      ),
      budgets: Object.fromEntries(Object.entries(state.budgets).filter(([key]) => key !== id)),
    })),

  /* ---------------------------------------------------------- movimientos */

  addTransaction: ({
    accountId,
    date,
    description,
    amountCents,
    categoryId = null,
    notes = "",
    excluded = false,
    source = "manual",
    dedupKey,
  }) => {
    const transaction: Transaction = {
      ...track(),
      accountId,
      date,
      description,
      amountCents,
      categoryId,
      notes,
      excluded,
      source,
      dedupKey,
    };
    set((state) => ({ transactions: { ...state.transactions, [transaction.id]: transaction } }));
    return transaction;
  },

  updateTransaction: (id, patch) =>
    set((state) => ({ transactions: patchEntity(state.transactions, id, patch) })),

  removeTransaction: (id) => set((state) => ({ transactions: softDelete(state.transactions, id) })),

  importTransactions: (accountId, rows, categoryId = null) => {
    // Las claves ya presentes en esta cuenta. Se comparan por cuenta y no
    // globalmente porque el mismo cargo puede existir de verdad en dos cuentas.
    const existing = new Set(
      Object.values(get().transactions)
        .filter((tx) => tx.accountId === accountId && !tx.deletedAt && tx.dedupKey)
        .map((tx) => tx.dedupKey as string),
    );

    const fresh: Collection<Transaction> = {};
    let duplicates = 0;

    for (const row of rows) {
      if (existing.has(row.dedupKey)) {
        duplicates += 1;
        continue;
      }
      existing.add(row.dedupKey);
      const transaction: Transaction = {
        ...track(),
        accountId,
        date: row.date,
        description: row.description,
        amountCents: row.amountCents,
        categoryId,
        notes: "",
        excluded: false,
        source: "import",
        dedupKey: row.dedupKey,
      };
      fresh[transaction.id] = transaction;
    }

    const added = Object.keys(fresh).length;
    if (added > 0) {
      set((state) => ({ transactions: { ...state.transactions, ...fresh } }));
    }
    return { added, duplicates };
  },

  /* ------------------------------------------- presupuestos y perfiles */

  setBudget: (categoryId, limitCents) =>
    set((state) => {
      const budgets = { ...state.budgets };
      if (limitCents === null || limitCents <= 0) delete budgets[categoryId];
      else budgets[categoryId] = limitCents;
      return { budgets };
    }),

  saveImportProfile: (name, mapping) => {
    // Un banco, un perfil: reimportar del mismo banco actualiza el que ya hay.
    const existing = Object.values(get().importProfiles).find(
      (profile) => !profile.deletedAt && profile.name.toLowerCase() === name.toLowerCase(),
    );
    if (existing) {
      const updated: ImportProfile = { ...existing, mapping, updatedAt: now() };
      set((state) => ({ importProfiles: { ...state.importProfiles, [updated.id]: updated } }));
      return updated;
    }
    const profile: ImportProfile = { ...track(), name, mapping };
    set((state) => ({ importProfiles: { ...state.importProfiles, [profile.id]: profile } }));
    return profile;
  },

  removeImportProfile: (id) =>
    set((state) => ({ importProfiles: softDelete(state.importProfiles, id) })),

  /* -------------------------------------------------------------- ajustes */

  updateSettings: (patch) => set((state) => ({ settings: { ...state.settings, ...patch } })),

  /* ----------------------------------------------------------- utilidades */

  loadDemoData: () => {
    const state = get();
    const myId = state.settings.myPersonId;
    if (!myId) return;

    const ana: Person = { ...track(), name: "Ana", emoji: "🌸", isMe: false };
    const bruno: Person = { ...track(), name: "Bruno", emoji: "🐻", isMe: false };
    const group: Group = {
      ...track(),
      name: "Piso de Gracia",
      emoji: "🏠",
      memberIds: [myId, ana.id, bruno.id],
      note: "Gastos comunes del piso",
    };

    const expense = (description: string, amountCents: number, payer: string, day: string): GroupExpense => ({
      ...track(),
      groupId: group.id,
      description,
      amountCents,
      date: day,
      paidBy: [{ personId: payer, amountCents }],
      mode: "equal",
      shares: group.memberIds.map((personId) => ({ personId, value: 0 })),
      categoryId: null,
    });

    const expenses = [
      expense("Alquiler marzo", 105000, myId, "2026-03-01"),
      expense("Compra semanal", 8745, ana.id, "2026-03-04"),
      expense("Factura de luz", 6320, bruno.id, "2026-03-07"),
      expense("Internet", 3599, myId, "2026-03-08"),
    ];

    set((current) => ({
      people: { ...current.people, [ana.id]: ana, [bruno.id]: bruno },
      groups: { ...current.groups, [group.id]: group },
      expenses: {
        ...current.expenses,
        ...Object.fromEntries(expenses.map((e) => [e.id, e])),
      },
    }));
  },

  resetAll: () => set(() => initialState()),
});

export const useStore = PERSIST
  ? create<Store>()(
      persist(creator, {
        name: "pelafly",
        version: STORAGE_VERSION,
        storage: createJSONStorage(() => localStorage),
        // Las acciones no se serializan; solo los datos.
        partialize: (state) => ({
          people: state.people,
          groups: state.groups,
          expenses: state.expenses,
          settlements: state.settlements,
          accounts: state.accounts,
          categories: state.categories,
          transactions: state.transactions,
          budgets: state.budgets,
          importProfiles: state.importProfiles,
          settings: state.settings,
        }),
        /**
         * El `merge` por defecto de zustand es plano: `settings` guardado
         * sustituye entero al de fábrica, así que un ajuste nuevo llega como
         * `undefined` a quien ya tenga datos en `localStorage`. Fusionarlo a
         * mano deja que los ajustes futuros estrenen su valor por defecto sin
         * tener que subir `STORAGE_VERSION` y tirar los datos de todos.
         */
        merge: (persisted, current) => {
          const saved = (persisted ?? {}) as Partial<State>;
          return {
            ...current,
            ...saved,
            settings: { ...current.settings, ...saved.settings },
          };
        },
      }),
    )
  : create<Store>()(creator);

/* ------------------------------------------------------------------- lectura */

/**
 * Hooks de lectura del store.
 *
 * Se exponen como hooks y no como selectores sueltos porque cualquier selector
 * que construya un array nuevo (filtrar, ordenar) devuelve una referencia
 * distinta en cada llamada, y Zustand compara el resultado por identidad: eso
 * dispara un render, que vuelve a llamar al selector, que devuelve otro array
 * nuevo, y la app se cuelga en un bucle infinito.
 *
 * `useShallow` corta el bucle comparando el array elemento a elemento y
 * devolviendo el anterior cuando no ha cambiado nada. Encapsularlo aquí evita
 * tener que acordarse en cada pantalla.
 */
/** Descarta lo borrado lógicamente. Se usa en todas las listas de la UI. */
function alive<T extends { deletedAt?: string }>(collection: Collection<T>): T[] {
  return Object.values(collection).filter((item) => !item.deletedAt);
}

export const usePeople = () => useStore(useShallow((state: Store) => alive(state.people)));
export const useGroups = () => useStore(useShallow((state: Store) => alive(state.groups)));
export const useAccounts = () => useStore(useShallow((state: Store) => alive(state.accounts)));
export const useCategories = () => useStore(useShallow((state: Store) => alive(state.categories)));
export const useImportProfiles = () =>
  useStore(useShallow((state: Store) => alive(state.importProfiles)));

/** Movimientos vivos, de la fecha más reciente a la más antigua. */
export const useTransactions = () =>
  useStore(
    useShallow((state: Store) =>
      alive(state.transactions).sort(
        (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
      ),
    ),
  );

/** Gastos vivos de un grupo, del más reciente al más antiguo. */
export function useGroupExpenses(groupId: string) {
  const selector = useMemo(
    () => (state: Store) =>
      alive(state.expenses)
        .filter((expense) => expense.groupId === groupId)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    [groupId],
  );
  return useStore(useShallow(selector));
}

/** Liquidaciones vivas de un grupo, de la más reciente a la más antigua. */
export function useGroupSettlements(groupId: string) {
  const selector = useMemo(
    () => (state: Store) =>
      alive(state.settlements)
        .filter((settlement) => settlement.groupId === groupId)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [groupId],
  );
  return useStore(useShallow(selector));
}

/*
 * Los índices por id devuelven el mapa del store tal cual. Su referencia solo
 * cambia cuando cambia el mapa, así que no necesitan comparación superficial.
 */

/** Índice de personas por id, para pintar listas sin buscar en bucle. */
export const usePeopleById = () => useStore((state) => state.people);

/** Índice de categorías por id. */
export const useCategoriesById = () => useStore((state) => state.categories);
