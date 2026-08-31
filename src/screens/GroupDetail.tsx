/** Un grupo: quién debe qué, los gastos y las liquidaciones. */
import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Block,
  Button,
  Card,
  List,
  ListButton,
  ListInput,
  ListItem,
  NavbarBackLink,
} from "konsta/react";

import { toast } from "../ui/toast";
import { IconTrash } from "../ui/icons";
import { AmountField } from "../components/AmountField";
import { ExpenseForm, type ExpenseDraft } from "../components/ExpenseForm";
import {
  Alert,
  Amount,
  AppPage,
  DANGER_COLORS,
  Caption,
  DateField,
  EmptyState,
  MediaEmoji,
  PopupPage,
  SectionTitle,
  toneOf,
} from "../components/common";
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

  const [expenseSheet, setExpenseSheet] = useState(false);
  const [editing, setEditing] = useState<GroupExpense | undefined>();
  const [settleSheet, setSettleSheet] = useState(false);

  const members = useMemo(
    () => (group?.memberIds ?? []).map((id) => peopleById[id]).filter(Boolean),
    [group?.memberIds, peopleById],
  );

  const report = useGroupReport(group?.memberIds ?? [], expenses, settlements);

  const backToGroups = <NavbarBackLink text="Grupos" onClick={() => navigate("/grupos")} />;

  if (!group || group.deletedAt) {
    return (
      <AppPage title="Grupo no encontrado" left={backToGroups}>
        <Block strong inset>
          <EmptyState emoji="🤷" title="Este grupo ya no existe" />
        </Block>
        <Block>
          <Button large rounded onClick={() => navigate("/grupos")}>
            Volver a grupos
          </Button>
        </Block>
      </AppPage>
    );
  }

  const myBalance =
    report?.balances.find((balance) => balance.personId === myPersonId)?.netCents ?? 0;

  const closeExpenseSheet = () => {
    setExpenseSheet(false);
    setEditing(undefined);
  };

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
    closeExpenseSheet();
  };

  return (
    <AppPage title={`${group.emoji} ${group.name}`} left={backToGroups}>
      {/* Lo primero que se quiere saber al abrir un grupo. */}
      <Card>
        <Caption>Tu situación</Caption>
        <div className="text-[26px] font-bold tracking-tight">
          <Amount tone={toneOf(myBalance)}>
            {myBalance === 0 ? "Estás en paz" : formatEurSigned(myBalance)}
          </Amount>
        </div>
        <div className="mt-1 text-xs opacity-60">
          {myBalance > 0
            ? "Te deben este dinero"
            : myBalance < 0
              ? "Debes este dinero"
              : "No debes nada y no te deben nada"}
        </div>
        {report && (
          <div className="mt-1 text-xs opacity-60">
            {formatEur(report.totalSpentCents)} en total · {members.length} persona
            {members.length === 1 ? "" : "s"}
          </div>
        )}
      </Card>

      {report?.warnings.map((warning) => (
        <Alert key={warning.expenseId + warning.message} tone="warning">
          {warning.message}
        </Alert>
      ))}

      {report && report.transfers.length > 0 && (
        <>
          <SectionTitle>Cómo quedar en paz</SectionTitle>
          <List strong inset dividers>
            {report.transfers.map((transfer) => {
              const from = peopleById[transfer.fromPersonId];
              const to = peopleById[transfer.toPersonId];
              return (
                <ListItem
                  key={`${transfer.fromPersonId}-${transfer.toPersonId}-${transfer.amountCents}`}
                  title={`${from?.name ?? "?"} paga a ${to?.name ?? "?"}`}
                  after={<Amount>{formatEur(transfer.amountCents)}</Amount>}
                  media={<MediaEmoji>→</MediaEmoji>}
                />
              );
            })}
            <ListButton onClick={() => setSettleSheet(true)}>Registrar un pago</ListButton>
          </List>
        </>
      )}

      {report && report.balances.length > 0 && (
        <>
          <SectionTitle>Saldos</SectionTitle>
          <List strong inset dividers>
            {report.balances.map((balance) => {
              const person = peopleById[balance.personId];
              return (
                <ListItem
                  key={balance.personId}
                  title={`${person?.name ?? "Alguien que ya no está"}${balance.personId === myPersonId ? " (tú)" : ""}`}
                  after={
                    <Amount tone={toneOf(balance.netCents)}>
                      {balance.netCents === 0 ? "0 €" : formatEurSigned(balance.netCents)}
                    </Amount>
                  }
                  footer={
                    <>
                      Puso {formatEur(balance.paidCents)} · le toca {formatEur(balance.owedCents)}
                      {balance.settledCents !== 0 &&
                        ` · pagos ${formatEurSigned(balance.settledCents)}`}
                    </>
                  }
                  media={<MediaEmoji>{person?.emoji ?? "❓"}</MediaEmoji>}
                />
              );
            })}
          </List>
        </>
      )}

      <SectionTitle>Gastos</SectionTitle>
      {expenses.length === 0 ? (
        <Block strong inset>
          <EmptyState emoji="🧾" title="Sin gastos todavía" hint="Añade el primero abajo." />
        </Block>
      ) : (
        <List strong inset dividers>
          {expenses.map((expense) => {
            const payer = peopleById[expense.paidBy[0]?.personId ?? ""];
            return (
              <ListItem
                link
                key={expense.id}
                onClick={() => {
                  setEditing(expense);
                  setExpenseSheet(true);
                }}
                title={expense.description}
                after={<Amount>{formatEur(expense.amountCents)}</Amount>}
                footer={
                  <>
                    {formatDate(expense.date)} · pagó {payer?.name ?? "?"} · {expense.shares.length}{" "}
                    participante
                    {expense.shares.length === 1 ? "" : "s"}
                  </>
                }
                media={
                  <MediaEmoji>
                    {expense.categoryId
                      ? (categories.find((c) => c.id === expense.categoryId)?.emoji ?? "🧾")
                      : "🧾"}
                  </MediaEmoji>
                }
              />
            );
          })}
        </List>
      )}

      {settlements.length > 0 && (
        <>
          <SectionTitle>Pagos registrados</SectionTitle>
          <List strong inset dividers>
            {settlements.map((settlement) => {
              const from = peopleById[settlement.fromPersonId];
              const to = peopleById[settlement.toPersonId];
              return (
                <ListItem
                  key={settlement.id}
                  title={`${from?.name ?? "?"} → ${to?.name ?? "?"}`}
                  after={
                    <span className="flex items-center gap-2">
                      <Amount>{formatEur(settlement.amountCents)}</Amount>
                      <Button
                        clear
                        small
                        aria-label={`Borrar el pago de ${from?.name ?? "?"}`}
                        onClick={() => {
                          removeSettlement(settlement.id);
                          toast("Pago borrado");
                        }}
                      >
                        <IconTrash width={20} height={20} />
                      </Button>
                    </span>
                  }
                  footer={
                    <>
                      {formatDate(settlement.date)}
                      {settlement.note ? ` · ${settlement.note}` : ""}
                    </>
                  }
                  media={<MediaEmoji>✅</MediaEmoji>}
                />
              );
            })}
          </List>
        </>
      )}

      <Block>
        <Button
          large
          rounded
          onClick={() => {
            setEditing(undefined);
            setExpenseSheet(true);
          }}
        >
          Añadir gasto
        </Button>
      </Block>

      {/* Se remonta con `key` al cambiar de gasto para que el formulario
          arranque limpio en vez de arrastrar el estado del anterior. */}
      <PopupPage
        opened={expenseSheet}
        title={editing ? "Editar gasto" : "Nuevo gasto"}
        onClose={closeExpenseSheet}
      >
        {/* No montar el formulario mientras está cerrado evita que su
            previsualización llame a Rust sin necesidad. */}
        {expenseSheet && (
          <>
            <ExpenseForm
              key={editing?.id ?? "new"}
              members={members}
              categories={categories}
              initial={editing}
              onSubmit={saveExpense}
              onCancel={closeExpenseSheet}
            />
            {editing && (
              <Block>
                <Button
                  colors={DANGER_COLORS}
                  rounded
                  large
                  onClick={() => {
                    removeExpense(editing.id);
                    closeExpenseSheet();
                    toast("Gasto borrado");
                  }}
                >
                  Borrar gasto
                </Button>
              </Block>
            )}
          </>
        )}
      </PopupPage>

      <SettleSheet
        open={settleSheet}
        onClose={() => setSettleSheet(false)}
        members={members}
        suggested={report?.transfers ?? []}
        onSubmit={({ fromPersonId, toPersonId, amountCents, date, note }) => {
          addSettlement({
            groupId,
            fromPersonId,
            toPersonId,
            amountCents,
            date,
            note,
          });
          setSettleSheet(false);
          toast("Pago registrado", "success");
        }}
      />
    </AppPage>
  );
}

/** Registrar un pago entre dos personas del grupo. */
function SettleSheet({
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
    onSubmit({
      fromPersonId,
      toPersonId,
      amountCents,
      date,
      note: note.trim(),
    });
  };

  return (
    <PopupPage opened={open} title="Registrar un pago" onClose={onClose}>
      {open && (
        <>
          {suggested.length > 0 && (
            <>
              <SectionTitle>Pagos sugeridos</SectionTitle>
              <List strong inset dividers>
                {suggested.map((transfer) => {
                  const from = members.find((m) => m.id === transfer.fromPersonId);
                  const to = members.find((m) => m.id === transfer.toPersonId);
                  return (
                    <ListItem
                      link
                      key={`${transfer.fromPersonId}-${transfer.toPersonId}`}
                      title={`${from?.name ?? "?"} → ${to?.name ?? "?"}`}
                      after={<Amount>{formatEurAbs(transfer.amountCents)}</Amount>}
                      onClick={() => {
                        setFrom(transfer.fromPersonId);
                        setTo(transfer.toPersonId);
                        setAmount(transfer.amountCents);
                      }}
                    />
                  );
                })}
              </List>
            </>
          )}

          <List strong inset>
            <ListInput
              label="Paga"
              type="select"
              dropdown
              value={fromPersonId}
              onChange={(event: React.ChangeEvent<HTMLSelectElement>) =>
                setFrom(event.currentTarget.value)
              }
            >
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </ListInput>
            <ListInput
              label="Recibe"
              type="select"
              dropdown
              value={toPersonId}
              onChange={(event: React.ChangeEvent<HTMLSelectElement>) =>
                setTo(event.currentTarget.value)
              }
            >
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </ListInput>
            <AmountField label="Importe" cents={amountCents} onChange={setAmount} />
            <DateField label="Fecha" value={date} onChange={setDate} />
            <ListInput
              label="Nota (opcional)"
              value={note}
              placeholder="Bizum, efectivo..."
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setNote(event.currentTarget.value)
              }
            />
          </List>

          <Block className="flex gap-2.5">
            <Button tonal rounded large onClick={onClose}>
              Cancelar
            </Button>
            <Button rounded large onClick={submit}>
              Registrar
            </Button>
          </Block>
        </>
      )}
    </PopupPage>
  );
}
