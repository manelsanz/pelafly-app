/** Un grupo: quién debe qué, los gastos y las liquidaciones. */
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { JAlert, JButton, JCard, JDialog, JIconButton, JInput, JSelect, toast } from "../ui/jelly";
import styles from "./GroupDetail.module.css";
import { AmountField } from "../components/AmountField";
import { ExpenseForm, type ExpenseDraft } from "../components/ExpenseForm";
import { DateField, EmptyState, Field, PageHeader, SectionTitle } from "../components/common";
import { useGroupReport } from "../lib/hooks";
import {
  useCategories,
  useGroupExpenses,
  useGroupSettlements,
  usePeopleById,
  useStore,
} from "../store/useStore";
import { formatDate, today } from "../lib/dates";
import { formatEur, formatEurAbs, formatEurSigned, type Cents } from "../lib/money";
import type { GroupExpense } from "../store/types";

export function GroupDetail() {
  const { groupId = "" } = useParams();
  const navigate = useNavigate();

  const group = useStore((state) => state.groups[groupId]);
  const peopleById = usePeopleById();
  const categories = useCategories();
  const expenses = useGroupExpenses(groupId);
  const settlements = useGroupSettlements(groupId);
  const myPersonId = useStore((state) => state.settings.myPersonId);

  const addExpense = useStore((state) => state.addExpense);
  const updateExpense = useStore((state) => state.updateExpense);
  const removeExpense = useStore((state) => state.removeExpense);
  const addSettlement = useStore((state) => state.addSettlement);
  const removeSettlement = useStore((state) => state.removeSettlement);

  const [expenseDialog, setExpenseDialog] = useState(false);
  const [editing, setEditing] = useState<GroupExpense | undefined>();
  const [settleDialog, setSettleDialog] = useState(false);

  const members = useMemo(
    () => (group?.memberIds ?? []).map((id) => peopleById[id]).filter(Boolean),
    [group?.memberIds, peopleById],
  );

  const report = useGroupReport(group?.memberIds ?? [], expenses, settlements);

  if (!group || group.deletedAt) {
    return (
      <>
        <PageHeader title="Grupo no encontrado" />
        <JCard>
          <EmptyState emoji="🤷" title="Este grupo ya no existe" />
        </JCard>
        <JButton block onClick={() => navigate("/grupos")}>
          Volver a grupos
        </JButton>
      </>
    );
  }

  const myBalance =
    report?.balances.find((balance) => balance.personId === myPersonId)?.netCents ?? 0;

  const saveExpense = (draft: ExpenseDraft) => {
    const payload = {
      description: draft.description,
      amountCents: draft.amountCents,
      date: draft.date,
      paidBy: [{ personId: draft.payerId, amountCents: draft.amountCents }],
      mode: draft.mode,
      shares: draft.shares,
      categoryId: draft.categoryId,
    };
    if (editing) {
      updateExpense(editing.id, payload);
      toast("Gasto actualizado", "success");
    } else {
      addExpense({ groupId, ...payload });
      toast("Gasto añadido", "success");
    }
    setExpenseDialog(false);
    setEditing(undefined);
  };

  return (
    <>
      <PageHeader
        title={`${group.emoji} ${group.name}`}
        subtitle={
          report
            ? `${formatEur(report.totalSpentCents)} en total · ${members.length} persona${members.length === 1 ? "" : "s"}`
            : undefined
        }
        action={
          <JIconButton label="Volver a grupos" onClick={() => navigate("/grupos")}>
            ✕
          </JIconButton>
        }
      />

      {/* Lo primero que se quiere saber al abrir un grupo. */}
      <JCard>
        <div className="tile__label">Tu situación</div>
        <div
          className={`tile__value amount ${myBalance > 0 ? "amount--positive" : myBalance < 0 ? "amount--negative" : ""}`}
        >
          {myBalance === 0 ? "Estás en paz" : formatEurSigned(myBalance)}
        </div>
        <div className="tile__hint">
          {myBalance > 0
            ? "Te deben este dinero"
            : myBalance < 0
              ? "Debes este dinero"
              : "No debes nada y no te deben nada"}
        </div>
      </JCard>

      {report?.warnings.map((warning) => (
        <JAlert key={warning.expenseId + warning.message} tone="warning" size="small">
          {warning.message}
        </JAlert>
      ))}

      {report && report.transfers.length > 0 && (
        <>
          <SectionTitle>Cómo quedar en paz</SectionTitle>
          <div className="list">
            {report.transfers.map((transfer) => {
              const from = peopleById[transfer.fromPersonId];
              const to = peopleById[transfer.toPersonId];
              return (
                <div
                  className="list__item list__item--static"
                  key={`${transfer.fromPersonId}-${transfer.toPersonId}-${transfer.amountCents}`}
                >
                  <span className="list__emoji" aria-hidden="true">
                    →
                  </span>
                  <span className="list__body">
                    <span className="list__title">
                      {from?.name ?? "?"} paga a {to?.name ?? "?"}
                    </span>
                    <span className="list__meta">
                      {report.transfers.length} pago
                      {report.transfers.length === 1 ? "" : "s"} para saldar el grupo
                    </span>
                  </span>
                  <span className="amount">{formatEur(transfer.amountCents)}</span>
                </div>
              );
            })}
          </div>
          <JButton variant="platinum" block onClick={() => setSettleDialog(true)}>
            Registrar un pago
          </JButton>
        </>
      )}

      <SectionTitle>Saldos</SectionTitle>
      <div className="list">
        {(report?.balances ?? []).map((balance) => {
          const person = peopleById[balance.personId];
          return (
            <div className="list__item list__item--static" key={balance.personId}>
              <span className="list__emoji" aria-hidden="true">
                {person?.emoji ?? "❓"}
              </span>
              <span className="list__body">
                <span className="list__title">
                  {person?.name ?? "Alguien que ya no está"}
                  {balance.personId === myPersonId ? " (tú)" : ""}
                </span>
                <span className="list__meta">
                  Puso {formatEur(balance.paidCents)} · le toca {formatEur(balance.owedCents)}
                  {balance.settledCents !== 0 &&
                    ` · pagos ${formatEurSigned(balance.settledCents)}`}
                </span>
              </span>
              <span
                className={`amount ${balance.netCents > 0 ? "amount--positive" : balance.netCents < 0 ? "amount--negative" : "muted"}`}
              >
                {balance.netCents === 0 ? "0 €" : formatEurSigned(balance.netCents)}
              </span>
            </div>
          );
        })}
      </div>

      <SectionTitle>Gastos</SectionTitle>
      {expenses.length === 0 ? (
        <JCard>
          <EmptyState emoji="🧾" title="Sin gastos todavía" hint="Añade el primero abajo." />
        </JCard>
      ) : (
        <div className="list">
          {expenses.map((expense) => {
            const payer = peopleById[expense.paidBy[0]?.personId ?? ""];
            return (
              <button
                type="button"
                className="list__item"
                key={expense.id}
                onClick={() => {
                  setEditing(expense);
                  setExpenseDialog(true);
                }}
              >
                <span className="list__emoji" aria-hidden="true">
                  {expense.categoryId
                    ? (categories.find((c) => c.id === expense.categoryId)?.emoji ?? "🧾")
                    : "🧾"}
                </span>
                <span className="list__body">
                  <span className="list__title truncate">{expense.description}</span>
                  <span className="list__meta">
                    {formatDate(expense.date)} · pagó {payer?.name ?? "?"} · {expense.shares.length}{" "}
                    participante
                    {expense.shares.length === 1 ? "" : "s"}
                  </span>
                </span>
                <span className="amount">{formatEur(expense.amountCents)}</span>
              </button>
            );
          })}
        </div>
      )}

      {settlements.length > 0 && (
        <>
          <SectionTitle>Pagos registrados</SectionTitle>
          <div className="list">
            {settlements.map((settlement) => {
              const from = peopleById[settlement.fromPersonId];
              const to = peopleById[settlement.toPersonId];
              return (
                <div className="list__item list__item--static" key={settlement.id}>
                  <span className="list__emoji" aria-hidden="true">
                    ✅
                  </span>
                  <span className="list__body">
                    <span className="list__title">
                      {from?.name ?? "?"} → {to?.name ?? "?"}
                    </span>
                    <span className="list__meta">
                      {formatDate(settlement.date)}
                      {settlement.note ? ` · ${settlement.note}` : ""}
                    </span>
                  </span>
                  <span className="amount">{formatEur(settlement.amountCents)}</span>
                  <JIconButton
                    label={`Borrar el pago de ${from?.name ?? "?"}`}
                    onClick={() => {
                      removeSettlement(settlement.id);
                      toast("Pago borrado");
                    }}
                  >
                    🗑
                  </JIconButton>
                </div>
              );
            })}
          </div>
        </>
      )}

      <div className="fab-row">
        <JButton
          block
          size="large"
          onClick={() => {
            setEditing(undefined);
            setExpenseDialog(true);
          }}
        >
          Añadir gasto
        </JButton>
      </div>

      <p className="small muted page-footnote">
        <Link to="/grupos">← Todos los grupos</Link>
      </p>

      <JDialog
        open={expenseDialog}
        onClose={() => {
          setExpenseDialog(false);
          setEditing(undefined);
        }}
        label={editing ? "Editar gasto" : "Nuevo gasto"}
      >
        {/* Se remonta con `key` al cambiar de gasto para que el formulario
            arranque limpio en vez de arrastrar el estado del anterior. */}
        <ExpenseFormWrapper
          key={editing?.id ?? "new"}
          open={expenseDialog}
          members={members}
          categories={categories}
          initial={editing}
          onSubmit={saveExpense}
          onCancel={() => {
            setExpenseDialog(false);
            setEditing(undefined);
          }}
          onDelete={
            editing
              ? () => {
                  removeExpense(editing.id);
                  setExpenseDialog(false);
                  setEditing(undefined);
                  toast("Gasto borrado");
                }
              : undefined
          }
        />
      </JDialog>

      <SettleDialog
        open={settleDialog}
        onClose={() => setSettleDialog(false)}
        members={members}
        suggested={report?.transfers ?? []}
        onSubmit={({ fromPersonId, toPersonId, amountCents, date, note }) => {
          addSettlement({ groupId, fromPersonId, toPersonId, amountCents, date, note });
          setSettleDialog(false);
          toast("Pago registrado", "success");
        }}
      />
    </>
  );
}

/** Añade el botón de borrar al formulario cuando se está editando. */
function ExpenseFormWrapper({
  open,
  members,
  categories,
  initial,
  onSubmit,
  onCancel,
  onDelete,
}: {
  open: boolean;
  members: Parameters<typeof ExpenseForm>[0]["members"];
  categories: Parameters<typeof ExpenseForm>[0]["categories"];
  initial?: GroupExpense;
  onSubmit: (draft: ExpenseDraft) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  // El diálogo mantiene sus hijos montados; no montar el formulario mientras
  // está cerrado evita que su previsualización llame a Rust sin necesidad.
  if (!open) return null;
  return (
    <>
      <ExpenseForm
        members={members}
        categories={categories}
        initial={initial}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />
      {onDelete && (
        <div className={styles.deleteRow}>
          <JButton variant="rose" block onClick={onDelete}>
            Borrar gasto
          </JButton>
        </div>
      )}
    </>
  );
}

/**
 * Registrar un pago entre dos personas del grupo.
 *
 * El `<JDialog>` se queda montado siempre y lo que aparece y desaparece es su
 * contenido. Desmontar el dialogo entero al cerrarlo se lleva por delante el
 * nodo que Jelly tiene movido a `<body>`, y ademas el formulario se reinicia
 * solo al volver a abrirse, que es lo que se quiere.
 */
function SettleDialog({
  open,
  onClose,
  members,
  suggested,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  members: { id: string; name: string; emoji: string }[];
  suggested: { fromPersonId: string; toPersonId: string; amountCents: Cents }[];
  onSubmit: (input: {
    fromPersonId: string;
    toPersonId: string;
    amountCents: Cents;
    date: string;
    note: string;
  }) => void;
}) {
  return (
    <JDialog open={open} onClose={onClose} label="Registrar un pago">
      {open && (
        <SettleForm
          members={members}
          suggested={suggested}
          onCancel={onClose}
          onSubmit={onSubmit}
        />
      )}
    </JDialog>
  );
}

function SettleForm({
  members,
  suggested,
  onCancel,
  onSubmit,
}: {
  members: { id: string; name: string; emoji: string }[];
  suggested: { fromPersonId: string; toPersonId: string; amountCents: Cents }[];
  onCancel: () => void;
  onSubmit: (input: {
    fromPersonId: string;
    toPersonId: string;
    amountCents: Cents;
    date: string;
    note: string;
  }) => void;
}) {
  // El primer pago sugerido es el que se va a registrar casi siempre, así que
  // el formulario arranca ya rellenado con él.
  const first = suggested[0];
  const [fromPersonId, setFrom] = useState(first?.fromPersonId ?? members[0]?.id ?? "");
  const [toPersonId, setTo] = useState(first?.toPersonId ?? members[1]?.id ?? "");
  const [amountCents, setAmount] = useState<Cents | null>(first?.amountCents ?? null);
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");

  const options = members.map((member) => ({
    value: member.id,
    label: `${member.emoji} ${member.name}`,
  }));

  const submit = () => {
    if (!amountCents || amountCents <= 0) {
      toast("Pon un importe mayor que cero", "warning");
      return;
    }
    if (fromPersonId === toPersonId) {
      toast("Elige dos personas distintas", "warning");
      return;
    }
    onSubmit({ fromPersonId, toPersonId, amountCents, date, note: note.trim() });
  };

  return (
    <div className="dialog-body form">
      <h2 className="dialog-title">Registrar un pago</h2>

      {suggested.length > 0 && (
        <Field label="Pagos sugeridos">
          <div className="stack--tight stack">
            {suggested.map((transfer) => {
              const from = members.find((m) => m.id === transfer.fromPersonId);
              const to = members.find((m) => m.id === transfer.toPersonId);
              return (
                <button
                  type="button"
                  key={`${transfer.fromPersonId}-${transfer.toPersonId}`}
                  className={`list__item ${styles.suggestion}`}
                  onClick={() => {
                    setFrom(transfer.fromPersonId);
                    setTo(transfer.toPersonId);
                    setAmount(transfer.amountCents);
                  }}
                >
                  <span className="list__body">
                    <span className="list__title">
                      {from?.name ?? "?"} → {to?.name ?? "?"}
                    </span>
                  </span>
                  <span className="amount">{formatEurAbs(transfer.amountCents)}</span>
                </button>
              );
            })}
          </div>
        </Field>
      )}

      <div className="form__row">
        <Field label="Paga">
          <JSelect value={fromPersonId} onValueChange={setFrom} options={options} />
        </Field>
        <Field label="Recibe">
          <JSelect value={toPersonId} onValueChange={setTo} options={options} />
        </Field>
      </div>

      <div className="form__row">
        <Field label="Importe">
          <AmountField cents={amountCents} onChange={setAmount} />
        </Field>
        <DateField label="Fecha" value={date} onChange={setDate} />
      </div>

      <Field label="Nota (opcional)">
        <JInput value={note} onValueChange={setNote} placeholder="Bizum, efectivo..." />
      </Field>

      <div className="form__actions">
        <JButton variant="platinum" onClick={onCancel}>
          Cancelar
        </JButton>
        <JButton onClick={submit}>Registrar</JButton>
      </div>
    </div>
  );
}
