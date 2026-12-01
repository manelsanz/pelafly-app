/**
 * Cuentas: dónde está tu dinero y qué ha pasado este mes.
 *
 * Las cuentas y sus movimientos comparten pantalla porque son la misma
 * pregunta vista de cerca y de lejos: cuánto tengo y en qué se ha ido. Tocar
 * una cuenta filtra la lista de abajo en vez de llevar a otro sitio.
 */
import { useMemo, useState } from "react";

import { useNavigate } from "react-router-dom";

import {
  JButton,
  JCard,
  JChip,
  JDialog,
  JIconButton,
  JInput,
  JSegmented,
  JSelect,
  JSwitch,
  toast,
} from "../ui/jelly";
import styles from "./Accounts.module.css";
import { AmountField } from "../components/AmountField";
import {
  DateField,
  EmptyState,
  Field,
  MonthPicker,
  PageHeader,
  SectionTitle,
  Tile,
} from "../components/common";
import { useReport } from "../lib/hooks";
import {
  useAccounts,
  useCategories,
  useCategoriesById,
  useTransactions,
  useStore,
} from "../store/useStore";
import { currentMonth, formatDate, monthOf, monthRange, today } from "../lib/dates";
import { formatEur, formatEurSigned, type Cents } from "../lib/money";
import type { Account, Transaction } from "../store/types";

type Filter = "all" | "expense" | "income";

const ACCOUNT_KINDS: { value: Account["kind"]; label: string; emoji: string }[] = [
  { value: "bank", label: "Cuenta bancaria", emoji: "🏦" },
  { value: "card", label: "Tarjeta", emoji: "💳" },
  { value: "cash", label: "Efectivo", emoji: "💵" },
  { value: "savings", label: "Ahorro", emoji: "🐷" },
];

export function Accounts() {
  const navigate = useNavigate();
  const [month, setMonth] = useState(currentMonth());
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [creating, setCreating] = useState(false);
  const [accountFilter, setAccountFilter] = useState<string | null>(null);
  const [accountDialog, setAccountDialog] = useState(false);
  const [accountName, setAccountName] = useState("");
  const [accountKind, setAccountKind] = useState<Account["kind"]>("bank");

  const allTransactions = useTransactions();
  const accounts = useAccounts();
  const categories = useCategories();
  const categoriesById = useCategoriesById();

  const addTransaction = useStore((state) => state.addTransaction);
  const updateTransaction = useStore((state) => state.updateTransaction);
  const removeTransaction = useStore((state) => state.removeTransaction);
  const addAccount = useStore((state) => state.addAccount);
  const removeAccount = useStore((state) => state.removeAccount);

  /**
   * Saldo actual de cada cuenta.
   *
   * Se suma aquí y no con el informe de Rust a propósito: aquel descarta los
   * movimientos marcados como excluidos, que es lo correcto para un informe de
   * gasto, pero un traspaso entre cuentas propias sí mueve dinero de verdad y
   * tiene que contar para el saldo.
   */
  const balances = useMemo(() => {
    const totals: Record<string, Cents> = {};
    for (const account of accounts) totals[account.id] = account.openingBalanceCents;
    for (const transaction of allTransactions) {
      if (transaction.accountId in totals) totals[transaction.accountId] += transaction.amountCents;
    }
    return totals;
  }, [accounts, allTransactions]);

  const monthTransactions = useMemo(
    () =>
      allTransactions.filter(
        (transaction) =>
          monthOf(transaction.date) === month &&
          (accountFilter === null || transaction.accountId === accountFilter),
      ),
    [allTransactions, month, accountFilter],
  );

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return monthTransactions.filter((transaction) => {
      if (filter === "expense" && transaction.amountCents >= 0) return false;
      if (filter === "income" && transaction.amountCents < 0) return false;
      if (needle && !transaction.description.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [monthTransactions, filter, search]);

  // Los totales se los pide a Rust para que sean los mismos que en el resumen.
  // `monthRange` calcula el último día real del mes: con un "-31" fijo,
  // febrero y los meses de 30 días darían una fecha imposible.
  const range = useMemo(() => monthRange(month), [month]);
  const report = useReport(
    allTransactions,
    useMemo(
      () => ({ ...range, accountIds: accountFilter ? [accountFilter] : null }),
      [range, accountFilter],
    ),
  );

  const filteredAccount = accountFilter
    ? accounts.find((account) => account.id === accountFilter)
    : undefined;

  return (
    <>
      <PageHeader title="Cuentas" action={<MonthPicker month={month} onChange={setMonth} />} />

      <div className="tile-grid">
        <Tile label="Entra" value={formatEur(report?.incomeCents ?? 0)} tone="positive" />
        <Tile label="Sale" value={formatEur(report?.expenseCents ?? 0)} tone="negative" />
        <Tile
          label="Balance"
          value={formatEurSigned(report?.netCents ?? 0)}
          tone={(report?.netCents ?? 0) >= 0 ? "positive" : "negative"}
        />
      </div>

      <SectionTitle>Tus cuentas</SectionTitle>
      <div className="list">
        {accounts.map((account) => {
          const balance = balances[account.id] ?? 0;
          const active = accountFilter === account.id;
          return (
            <div className="list__item list__item--static" key={account.id}>
              {/* Tocar la cuenta filtra los movimientos de abajo; volver a
                  tocarla quita el filtro. */}
              <button
                type="button"
                className={styles.accountRow}
                aria-pressed={active}
                onClick={() => setAccountFilter(active ? null : account.id)}
              >
                <span className="list__emoji" aria-hidden="true">
                  {account.emoji}
                </span>
                <span className="list__body">
                  <span className="list__title">{account.name}</span>
                  <span className="list__meta">
                    {ACCOUNT_KINDS.find((kind) => kind.value === account.kind)?.label ??
                      account.kind}
                    {" · "}
                    {allTransactions.filter((t) => t.accountId === account.id).length} movimientos
                  </span>
                </span>
                <span className={`amount ${balance < 0 ? "amount--negative" : ""}`}>
                  {formatEur(balance)}
                </span>
              </button>
              {accounts.length > 1 && (
                <JIconButton
                  label={`Borrar ${account.name}`}
                  onClick={() => {
                    if (accountFilter === account.id) setAccountFilter(null);
                    removeAccount(account.id);
                    toast(`Cuenta "${account.name}" borrada`);
                  }}
                >
                  🗑
                </JIconButton>
              )}
            </div>
          );
        })}
      </div>

      <div className={styles.accountActions}>
        <JButton variant="platinum" block onClick={() => setAccountDialog(true)}>
          Añadir cuenta
        </JButton>
        <JButton variant="platinum" block onClick={() => navigate("/cuentas/importar")}>
          📥 Importar
        </JButton>
      </div>

      <SectionTitle>Movimientos</SectionTitle>

      {filteredAccount && (
        <div>
          <JChip onRemove={() => setAccountFilter(null)}>
            Solo {filteredAccount.emoji} {filteredAccount.name}
          </JChip>
        </div>
      )}

      <div className="stack--tight stack">
        <JSegmented
          value={filter}
          onValueChange={(next) => setFilter(next as Filter)}
          label="Filtrar por tipo"
          options={[
            { value: "all", label: "Todos" },
            { value: "expense", label: "Gastos" },
            { value: "income", label: "Ingresos" },
          ]}
        />
        <div className="field">
          <JInput
            value={search}
            onValueChange={setSearch}
            type="search"
            placeholder="Buscar por concepto"
            label="Buscar"
          />
        </div>
      </div>

      <div>
        {visible.length === 0 ? (
          <JCard>
            <EmptyState
              emoji="💳"
              title={
                monthTransactions.length === 0
                  ? "Sin movimientos este mes"
                  : "Nada coincide con el filtro"
              }
              hint={
                monthTransactions.length === 0
                  ? "Importa un extracto del banco o apunta uno a mano."
                  : undefined
              }
            />
          </JCard>
        ) : (
          <div className="list">
            {visible.map((transaction) => {
              const category = transaction.categoryId
                ? categoriesById[transaction.categoryId]
                : undefined;
              return (
                <button
                  type="button"
                  className="list__item"
                  key={transaction.id}
                  onClick={() => setEditing(transaction)}
                >
                  <span className="list__emoji" aria-hidden="true">
                    {category?.emoji ?? "❓"}
                  </span>
                  <span className="list__body">
                    <span className="list__title truncate">
                      {transaction.description || "Sin concepto"}
                    </span>
                    <span className="list__meta">
                      {formatDate(transaction.date)}
                      {category ? ` · ${category.name}` : " · sin categoría"}
                      {transaction.source === "import" ? " · importado" : ""}
                      {transaction.excluded ? " · excluido" : ""}
                    </span>
                  </span>
                  <span
                    className={`amount ${transaction.excluded ? "muted" : transaction.amountCents >= 0 ? "amount--positive" : "amount--negative"}`}
                  >
                    {formatEurSigned(transaction.amountCents)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="fab-row">
        <JButton block size="large" onClick={() => setCreating(true)}>
          Apuntar movimiento
        </JButton>
      </div>

      <JDialog open={accountDialog} onClose={() => setAccountDialog(false)} label="Añadir cuenta">
        <div className="dialog-body form">
          <h2 className="dialog-title">Añadir cuenta</h2>
          <Field label="Nombre">
            <JInput
              value={accountName}
              onValueChange={setAccountName}
              placeholder="Cuenta nómina, tarjeta..."
            />
          </Field>
          <Field label="Tipo">
            <JSelect
              value={accountKind}
              onValueChange={(value) => setAccountKind(value as Account["kind"])}
              options={ACCOUNT_KINDS.map((kind) => ({
                value: kind.value,
                label: `${kind.emoji} ${kind.label}`,
              }))}
            />
          </Field>
          <div className="form__actions">
            <JButton variant="platinum" onClick={() => setAccountDialog(false)}>
              Cancelar
            </JButton>
            <JButton
              onClick={() => {
                const name = accountName.trim();
                if (!name) {
                  toast("Ponle un nombre a la cuenta", "warning");
                  return;
                }
                const emoji = ACCOUNT_KINDS.find((k) => k.value === accountKind)?.emoji ?? "🏦";
                addAccount({ name, kind: accountKind, emoji });
                setAccountName("");
                setAccountDialog(false);
                toast("Cuenta añadida", "success");
              }}
            >
              Añadir
            </JButton>
          </div>
        </div>
      </JDialog>

      {/* Alta */}
      <JDialog open={creating} onClose={() => setCreating(false)} label="Nuevo movimiento">
        {creating && (
          <TransactionForm
            accounts={accounts}
            categories={categories}
            defaultAccountId={accountFilter ?? accounts[0]?.id ?? ""}
            onSubmit={(draft) => {
              addTransaction(draft);
              setCreating(false);
              toast("Movimiento apuntado", "success");
            }}
            onCancel={() => setCreating(false)}
          />
        )}
      </JDialog>

      {/* Edición */}
      <JDialog open={editing !== null} onClose={() => setEditing(null)} label="Editar movimiento">
        {editing && (
          <TransactionForm
            key={editing.id}
            accounts={accounts}
            categories={categories}
            defaultAccountId={editing.accountId}
            initial={editing}
            onSubmit={(draft) => {
              updateTransaction(editing.id, draft);
              setEditing(null);
              toast("Movimiento actualizado", "success");
            }}
            onCancel={() => setEditing(null)}
            onDelete={() => {
              removeTransaction(editing.id);
              setEditing(null);
              toast("Movimiento borrado");
            }}
          />
        )}
      </JDialog>
    </>
  );
}

type Draft = {
  accountId: string;
  date: string;
  description: string;
  amountCents: Cents;
  categoryId: string | null;
  notes: string;
  excluded: boolean;
};

function TransactionForm({
  accounts,
  categories,
  defaultAccountId,
  initial,
  onSubmit,
  onCancel,
  onDelete,
}: {
  accounts: { id: string; name: string; emoji: string }[];
  categories: { id: string; name: string; emoji: string; kind: "expense" | "income" }[];
  defaultAccountId: string;
  initial?: Transaction;
  onSubmit: (draft: Draft) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  // El signo se maneja aparte del importe: pedir que se escriba "-45,60" es
  // una fuente de errores, y en un móvil el menos no siempre está a mano.
  const [kind, setKind] = useState<"expense" | "income">(
    initial && initial.amountCents >= 0 ? "income" : "expense",
  );
  const [amountCents, setAmountCents] = useState<Cents | null>(
    initial ? Math.abs(initial.amountCents) : null,
  );
  const [description, setDescription] = useState(initial?.description ?? "");
  const [date, setDate] = useState(initial?.date ?? today());
  const [accountId, setAccountId] = useState(initial?.accountId ?? defaultAccountId);
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [excluded, setExcluded] = useState(initial?.excluded ?? false);

  // Las categorías de gasto y de ingreso no se mezclan en el desplegable.
  const options = categories.filter((category) => category.kind === kind);

  const submit = () => {
    if (amountCents === null || amountCents === 0) {
      toast("Falta el importe", "warning");
      return;
    }
    if (!accountId) {
      toast("Elige una cuenta", "warning");
      return;
    }
    onSubmit({
      accountId,
      date,
      description: description.trim(),
      amountCents: kind === "expense" ? -Math.abs(amountCents) : Math.abs(amountCents),
      categoryId: categoryId || null,
      notes: notes.trim(),
      excluded,
    });
  };

  return (
    <div className="dialog-body form">
      <h2 className="dialog-title">{initial ? "Editar movimiento" : "Nuevo movimiento"}</h2>

      <JSegmented
        value={kind}
        onValueChange={(next) => {
          setKind(next as "expense" | "income");
          // La categoría anterior es del otro tipo y ya no vale.
          setCategoryId("");
        }}
        label="Tipo de movimiento"
        options={[
          { value: "expense", label: "Gasto" },
          { value: "income", label: "Ingreso" },
        ]}
      />

      <div className="form__row">
        <Field label="Importe">
          <AmountField cents={amountCents} onChange={setAmountCents} />
        </Field>
        <DateField label="Fecha" value={date} onChange={setDate} />
      </div>

      <Field label="Concepto">
        <JInput
          value={description}
          onValueChange={setDescription}
          placeholder="Compra, nómina, recibo..."
        />
      </Field>

      <Field label="Cuenta">
        <JSelect
          value={accountId}
          onValueChange={setAccountId}
          options={accounts.map((account) => ({
            value: account.id,
            label: `${account.emoji} ${account.name}`,
          }))}
        />
      </Field>

      <Field label="Categoría">
        <JSelect
          value={categoryId}
          onValueChange={setCategoryId}
          placeholder="Sin categoría"
          options={options.map((category) => ({
            value: category.id,
            label: `${category.emoji} ${category.name}`,
          }))}
        />
      </Field>

      <Field label="Notas (opcional)">
        <JInput value={notes} onValueChange={setNotes} placeholder="Lo que quieras recordar" />
      </Field>

      <JSwitch checked={excluded} onCheckedChange={setExcluded}>
        Excluir de los totales
      </JSwitch>
      <p className="small muted form__hint">
        Para traspasos entre tus propias cuentas y cosas que no son gasto real.
      </p>

      <div className="form__actions">
        <JButton variant="platinum" onClick={onCancel}>
          Cancelar
        </JButton>
        <JButton onClick={submit}>{initial ? "Guardar" : "Apuntar"}</JButton>
      </div>

      {onDelete && (
        <JButton variant="rose" block onClick={onDelete}>
          Borrar movimiento
        </JButton>
      )}
    </div>
  );
}
