/**
 * Cuentas: dónde está tu dinero y qué ha pasado este mes.
 *
 * Las cuentas y sus movimientos viven en la misma pantalla porque son la misma
 * pregunta vista de cerca y de lejos: cuánto tengo y en qué se ha ido. Tocar
 * una cuenta filtra la lista de abajo en vez de llevar a otra pantalla.
 */
import { useMemo, useState } from "react";
import {
  Block,
  Button,
  Chip,
  Dialog,
  DialogButton,
  Link,
  List,
  ListButton,
  ListInput,
  ListItem,
  Segmented,
  SegmentedButton,
  Toggle,
} from "konsta/react";

import { toast } from "../ui/toast";
import { IconTrash } from "../ui/icons";
import { AmountField } from "../components/AmountField";
import {
  Amount,
  AppPage,
  DANGER_COLORS,
  DateField,
  EmptyState,
  MediaEmoji,
  MonthPicker,
  PopupPage,
  SectionTitle,
  Tile,
  TileGrid,
  toneOf,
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

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "expense", label: "Gastos" },
  { value: "income", label: "Ingresos" },
];

const ACCOUNT_KINDS: { value: Account["kind"]; label: string; emoji: string }[] = [
  { value: "bank", label: "Cuenta bancaria", emoji: "🏦" },
  { value: "card", label: "Tarjeta", emoji: "💳" },
  { value: "cash", label: "Efectivo", emoji: "💵" },
  { value: "savings", label: "Ahorro", emoji: "🐷" },
];

export function Accounts() {
  const [month, setMonth] = useState(currentMonth());
  const [accountFilter, setAccountFilter] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [creating, setCreating] = useState(false);
  const [accountPopup, setAccountPopup] = useState(false);

  const allTransactions = useTransactions();
  const accounts = useAccounts();
  const categories = useCategories();
  const categoriesById = useCategoriesById();

  const addTransaction = useStore((state) => state.addTransaction);
  const updateTransaction = useStore((state) => state.updateTransaction);
  const removeTransaction = useStore((state) => state.removeTransaction);
  const removeAccount = useStore((state) => state.removeAccount);

  /**
   * Saldo actual de cada cuenta.
   *
   * Se suma aquí y no con `summarize` de Rust a propósito: aquel descarta los
   * movimientos marcados como excluidos, que es lo correcto para un informe de
   * gasto, pero un traspaso entre tus cuentas sí mueve dinero de verdad y tiene
   * que contar para el saldo.
   */
  const balances = useMemo(() => {
    const totals: Record<string, Cents> = {};
    for (const account of accounts) totals[account.id] = account.openingBalanceCents;
    for (const transaction of allTransactions) {
      if (transaction.accountId in totals) totals[transaction.accountId] += transaction.amountCents;
    }
    return totals;
  }, [accounts, allTransactions]);

  const totalBalance = useMemo(
    () => accounts.reduce((sum, account) => sum + (balances[account.id] ?? 0), 0),
    [accounts, balances],
  );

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

  const filtered = accountFilter ? accounts.find((a) => a.id === accountFilter) : undefined;

  return (
    <AppPage
      title="Cuentas"
      subnavbar={<MonthPicker month={month} onChange={setMonth} />}
      right={<Link href="#/cuentas/importar">Importar</Link>}
    >
      <TileGrid cols={3}>
        <Tile label="Entra" value={formatEur(report?.incomeCents ?? 0)} tone="positive" />
        <Tile label="Sale" value={formatEur(report?.expenseCents ?? 0)} tone="negative" />
        <Tile
          label="Balance"
          value={formatEurSigned(report?.netCents ?? 0)}
          tone={(report?.netCents ?? 0) >= 0 ? "positive" : "negative"}
        />
      </TileGrid>

      <SectionTitle>Tus cuentas</SectionTitle>
      <List strong inset dividers>
        {accounts.map((account) => {
          const balance = balances[account.id] ?? 0;
          const active = accountFilter === account.id;
          return (
            <ListItem
              key={account.id}
              link
              chevron={false}
              // Tocar la cuenta filtra los movimientos de abajo; volver a
              // tocarla quita el filtro.
              onClick={() => setAccountFilter(active ? null : account.id)}
              title={account.name}
              footer={
                <>
                  {ACCOUNT_KINDS.find((kind) => kind.value === account.kind)?.label ?? account.kind}
                  {active ? " · filtrando" : ""}
                </>
              }
              after={<Amount tone={balance < 0 ? "negative" : undefined}>{formatEur(balance)}</Amount>}
              media={<MediaEmoji>{account.emoji}</MediaEmoji>}
            />
          );
        })}
        {accounts.length > 1 && (
          <ListItem
            title="Total"
            after={<Amount tone={toneOf(totalBalance)}>{formatEur(totalBalance)}</Amount>}
          />
        )}
        <ListButton onClick={() => setAccountPopup(true)}>Añadir cuenta</ListButton>
      </List>

      <SectionTitle>Movimientos</SectionTitle>

      {filtered && (
        <Block className="pt-0">
          <Chip deleteButton onDelete={() => setAccountFilter(null)}>
            Solo {filtered.emoji} {filtered.name}
          </Chip>
        </Block>
      )}

      <Block className="pt-0">
        <Segmented rounded>
          {FILTERS.map((option) => (
            <SegmentedButton
              key={option.value}
              active={filter === option.value}
              onClick={() => setFilter(option.value)}
            >
              {option.label}
            </SegmentedButton>
          ))}
        </Segmented>
      </Block>

      <List strong inset>
        <ListInput
          type="search"
          placeholder="Buscar por concepto"
          value={search}
          clearButton={search.length > 0}
          onClear={() => setSearch("")}
          onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
            setSearch(event.currentTarget.value)
          }
        />
      </List>

      {visible.length === 0 ? (
        <Block strong inset>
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
        </Block>
      ) : (
        <List strong inset dividers>
          {visible.map((transaction) => {
            const category = transaction.categoryId
              ? categoriesById[transaction.categoryId]
              : undefined;
            return (
              <ListItem
                link
                key={transaction.id}
                onClick={() => setEditing(transaction)}
                title={transaction.description || "Sin concepto"}
                after={
                  <Amount
                    tone={transaction.excluded ? "muted" : toneOfAmount(transaction.amountCents)}
                  >
                    {formatEurSigned(transaction.amountCents)}
                  </Amount>
                }
                footer={
                  <>
                    {formatDate(transaction.date)}
                    {category ? ` · ${category.name}` : " · sin categoría"}
                    {transaction.source === "import" ? " · importado" : ""}
                    {transaction.excluded ? " · excluido" : ""}
                  </>
                }
                media={<MediaEmoji>{category?.emoji ?? "❓"}</MediaEmoji>}
              />
            );
          })}
        </List>
      )}

      <Block>
        <Button large rounded onClick={() => setCreating(true)}>
          Apuntar movimiento
        </Button>
      </Block>

      {/* No montar el formulario mientras el popup está cerrado lo deja limpio
          en la siguiente apertura, sin arrastrar lo que se tecleó antes. */}
      <PopupPage opened={creating} title="Nuevo movimiento" onClose={() => setCreating(false)}>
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
      </PopupPage>

      <PopupPage
        opened={editing !== null}
        title="Editar movimiento"
        onClose={() => setEditing(null)}
      >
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
      </PopupPage>

      <AccountPopup
        opened={accountPopup}
        onClose={() => setAccountPopup(false)}
        accounts={accounts}
        onDelete={(account) => {
          if (accountFilter === account.id) setAccountFilter(null);
          removeAccount(account.id);
          toast(`Cuenta "${account.name}" borrada`);
        }}
      />
    </AppPage>
  );
}

/** Un ingreso se ve en verde y un gasto en rojo, aunque el cero no sea deuda. */
function toneOfAmount(cents: Cents) {
  return cents >= 0 ? "positive" : "negative";
}

/** Alta de cuenta, y borrado de las que ya hay. */
function AccountPopup({
  opened,
  onClose,
  accounts,
  onDelete,
}: {
  opened: boolean;
  onClose: () => void;
  accounts: Account[];
  onDelete: (account: Account) => void;
}) {
  const addAccount = useStore((state) => state.addAccount);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Account["kind"]>("bank");
  const [opening, setOpening] = useState<Cents | null>(null);

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      toast("Ponle un nombre a la cuenta", "warning");
      return;
    }
    const emoji = ACCOUNT_KINDS.find((k) => k.value === kind)?.emoji ?? "🏦";
    addAccount({ name: trimmed, kind, emoji, openingBalanceCents: opening ?? 0 });
    setName("");
    setOpening(null);
    onClose();
    toast("Cuenta añadida", "success");
  };

  return (
    <PopupPage opened={opened} title="Cuentas" onClose={onClose}>
      <List strong inset>
        <ListInput
          label="Nombre"
          value={name}
          placeholder="Cuenta nómina, tarjeta..."
          onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
            setName(event.currentTarget.value)
          }
        />
        <ListInput
          label="Tipo"
          type="select"
          dropdown
          value={kind}
          onChange={(event: React.ChangeEvent<HTMLSelectElement>) =>
            setKind(event.currentTarget.value as Account["kind"])
          }
        >
          {ACCOUNT_KINDS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.emoji} {option.label}
            </option>
          ))}
        </ListInput>
        <AmountField label="Saldo de partida" cents={opening} onChange={setOpening} />
      </List>
      <Block className="pt-0 text-xs opacity-60">
        Lo que hay en la cuenta hoy, antes de apuntar nada. Sin esto el saldo
        cuadra con lo que importes, pero no con lo que dice el banco.
      </Block>

      <Block>
        <Button large rounded onClick={submit}>
          Añadir cuenta
        </Button>
      </Block>

      {accounts.length > 1 && (
        <>
          <SectionTitle>Borrar una cuenta</SectionTitle>
          <List strong inset dividers>
            {accounts.map((account) => (
              <ListItem
                key={account.id}
                title={account.name}
                media={<MediaEmoji>{account.emoji}</MediaEmoji>}
                after={<DeleteAccountButton account={account} onDelete={onDelete} />}
              />
            ))}
          </List>
        </>
      )}
    </PopupPage>
  );
}

/** Borrar una cuenta se lleva sus movimientos por delante: se pregunta antes. */
function DeleteAccountButton({
  account,
  onDelete,
}: {
  account: Account;
  onDelete: (account: Account) => void;
}) {
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <Button clear small aria-label={`Borrar ${account.name}`} onClick={() => setConfirming(true)}>
        <IconTrash width={20} height={20} />
      </Button>
      <Dialog
        opened={confirming}
        onBackdropClick={() => setConfirming(false)}
        title={`¿Borrar "${account.name}"?`}
        content="Sus movimientos dejan de contar en los totales. No hay forma de recuperarlo."
        buttons={
          <>
            <DialogButton onClick={() => setConfirming(false)}>Cancelar</DialogButton>
            <DialogButton
              strong
              onClick={() => {
                setConfirming(false);
                onDelete(account);
              }}
            >
              Borrar
            </DialogButton>
          </>
        }
      />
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
    <>
      <Block>
        <Segmented rounded outline>
          {(
            [
              { value: "expense", label: "Gasto" },
              { value: "income", label: "Ingreso" },
            ] as const
          ).map((option) => (
            <SegmentedButton
              key={option.value}
              active={kind === option.value}
              onClick={() => {
                setKind(option.value);
                // La categoría anterior es del otro tipo y ya no vale.
                setCategoryId("");
              }}
            >
              {option.label}
            </SegmentedButton>
          ))}
        </Segmented>
      </Block>

      <List strong inset>
        <AmountField label="Importe" cents={amountCents} onChange={setAmountCents} />
        <DateField label="Fecha" value={date} onChange={setDate} />
        <ListInput
          label="Concepto"
          value={description}
          placeholder="Compra, nómina, recibo..."
          onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
            setDescription(event.currentTarget.value)
          }
        />
        <ListInput
          label="Cuenta"
          type="select"
          dropdown
          value={accountId}
          onChange={(event: React.ChangeEvent<HTMLSelectElement>) =>
            setAccountId(event.currentTarget.value)
          }
        >
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.emoji} {account.name}
            </option>
          ))}
        </ListInput>
        <ListInput
          label="Categoría"
          type="select"
          dropdown
          value={categoryId}
          onChange={(event: React.ChangeEvent<HTMLSelectElement>) =>
            setCategoryId(event.currentTarget.value)
          }
        >
          <option value="">Sin categoría</option>
          {options.map((category) => (
            <option key={category.id} value={category.id}>
              {category.emoji} {category.name}
            </option>
          ))}
        </ListInput>
        <ListInput
          label="Notas (opcional)"
          value={notes}
          placeholder="Lo que quieras recordar"
          onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
            setNotes(event.currentTarget.value)
          }
        />
        <ListItem
          label
          title="Excluir de los totales"
          footer="Para traspasos entre tus propias cuentas y cosas que no son gasto real."
          after={
            <Toggle
              component="div"
              checked={excluded}
              onChange={() => setExcluded((current) => !current)}
            />
          }
        />
      </List>

      <Block className="flex gap-2.5">
        <Button tonal rounded large onClick={onCancel}>
          Cancelar
        </Button>
        <Button rounded large onClick={submit}>
          {initial ? "Guardar" : "Apuntar"}
        </Button>
      </Block>

      {onDelete && <DeleteButton onDelete={onDelete} />}
    </>
  );
}

/** Borra tras confirmación: la acción es irreversible. */
function DeleteButton({ onDelete }: { onDelete: () => void }) {
  const [confirming, setConfirming] = useState(false);

  return (
    <Block>
      <Button colors={DANGER_COLORS} rounded large onClick={() => setConfirming(true)}>
        Borrar movimiento
      </Button>
      <Dialog
        opened={confirming}
        onBackdropClick={() => setConfirming(false)}
        title="¿Borrar movimiento?"
        content="No hay forma de recuperarlo."
        buttons={
          <>
            <DialogButton onClick={() => setConfirming(false)}>Cancelar</DialogButton>
            <DialogButton
              strong
              onClick={() => {
                setConfirming(false);
                onDelete();
              }}
            >
              Borrar
            </DialogButton>
          </>
        }
      />
    </Block>
  );
}
