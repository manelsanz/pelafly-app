/** Movimientos personales: listado, alta manual y clasificación. */
import { useMemo, useState } from "react";

import {
  JButton,
  JCard,
  JDialog,
  JInput,
  JSegmented,
  JSelect,
  JSwitch,
  toast,
} from "../ui/jelly";
import { AmountField } from "../components/AmountField";
import { DateField, EmptyState, Field, MonthPicker, PageHeader, Tile } from "../components/common";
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
import type { Transaction } from "../store/types";

type Filter = "all" | "expense" | "income";

export function Transactions() {
  const [month, setMonth] = useState(currentMonth());
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [creating, setCreating] = useState(false);

  const allTransactions = useTransactions();
  const accounts = useAccounts();
  const categories = useCategories();
  const categoriesById = useCategoriesById();

  const addTransaction = useStore((state) => state.addTransaction);
  const updateTransaction = useStore((state) => state.updateTransaction);
  const removeTransaction = useStore((state) => state.removeTransaction);

  const monthTransactions = useMemo(
    () => allTransactions.filter((transaction) => monthOf(transaction.date) === month),
    [allTransactions, month],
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
  const report = useReport(allTransactions, monthRange(month));

  return (
    <>
      <PageHeader
        title="Movimientos"
        subtitle={`${monthTransactions.length} este mes`}
        action={<MonthPicker month={month} onChange={setMonth} />}
      />

      <div className="tile-grid">
        <Tile label="Entra" value={formatEur(report?.incomeCents ?? 0)} tone="positive" />
        <Tile label="Sale" value={formatEur(report?.expenseCents ?? 0)} tone="negative" />
        <Tile
          label="Balance"
          value={formatEurSigned(report?.netCents ?? 0)}
          tone={(report?.netCents ?? 0) >= 0 ? "positive" : "negative"}
        />
      </div>

      <div className="stack--tight stack" style={{ marginTop: 16 }}>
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

      <div style={{ marginTop: 16 }}>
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

      <div className="fab-row" style={{ marginTop: 20 }}>
        <JButton block size="large" onClick={() => setCreating(true)}>
          Apuntar movimiento
        </JButton>
      </div>

      {/* Alta */}
      <JDialog open={creating} onClose={() => setCreating(false)} label="Nuevo movimiento">
        {creating && (
          <TransactionForm
            accounts={accounts}
            categories={categories}
            defaultAccountId={accounts[0]?.id ?? ""}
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
      <p className="small muted" style={{ marginTop: -6 }}>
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
