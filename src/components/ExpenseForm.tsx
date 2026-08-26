/**
 * Alta y edición de un gasto de grupo.
 *
 * La previsualización de "a cada uno le toca X" no se calcula aquí: se le pide
 * a Rust el mismo `compute_group` que usa la pantalla del grupo. Reimplementar
 * el reparto en TypeScript sería tener dos versiones de la misma aritmética,
 * y la que decide las deudas de verdad es la de Rust.
 */
import { useEffect, useMemo, useState } from "react";

import { JButton, JCheckbox, JInput, JSegmented, JSelect, toast } from "../ui/jelly";
import { AmountField } from "./AmountField";
import { DateField, Field } from "./common";
import { computeGroup, type ExpenseInput, type SplitMode } from "../lib/api";
import { centsToInput, formatEur, parseAmountInput, type Cents } from "../lib/money";
import { today } from "../lib/dates";
import type { Category, GroupExpense, Person } from "../store/types";

const MODES: { value: SplitMode; label: string }[] = [
  { value: "equal", label: "Iguales" },
  { value: "shares", label: "Partes" },
  { value: "exact", label: "Exacto" },
  { value: "percent", label: "%" },
];

export type ExpenseDraft = {
  description: string;
  amountCents: Cents;
  date: string;
  payerId: string;
  mode: SplitMode;
  shares: { personId: string; value: number }[];
  categoryId: string | null;
};

export function ExpenseForm({
  members,
  categories,
  initial,
  onSubmit,
  onCancel,
}: {
  members: Person[];
  categories: Category[];
  /** Gasto existente al editar, o nada al crear. */
  initial?: GroupExpense;
  onSubmit: (draft: ExpenseDraft) => void;
  onCancel: () => void;
}) {
  const [description, setDescription] = useState(initial?.description ?? "");
  const [amountCents, setAmountCents] = useState<Cents | null>(initial?.amountCents ?? null);
  const [date, setDate] = useState(initial?.date ?? today());
  const [payerId, setPayerId] = useState(initial?.paidBy[0]?.personId ?? members[0]?.id ?? "");
  const [mode, setMode] = useState<SplitMode>(initial?.mode ?? "equal");
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
  const [participants, setParticipants] = useState<string[]>(
    initial?.shares.map((share) => share.personId) ?? members.map((member) => member.id),
  );

  /**
   * Valor por persona, como texto.
   *
   * Se guarda el texto y no el número para que se pueda escribir "12," y
   * seguir por los decimales sin que el campo se reformatee a mitad.
   */
  const [values, setValues] = useState<Record<string, string>>(() => {
    const initialValues: Record<string, string> = {};
    for (const share of initial?.shares ?? []) {
      initialValues[share.personId] =
        initial?.mode === "exact"
          ? centsToInput(share.value)
          : initial?.mode === "percent"
            ? `${share.value / 100}`
            : `${share.value}`;
    }
    return initialValues;
  });

  /** Convierte el texto de cada participante al entero que espera Rust. */
  const shares = useMemo(() => {
    return participants.map((personId) => {
      const raw = values[personId] ?? "";
      if (mode === "equal") return { personId, value: 0 };
      if (mode === "exact") return { personId, value: parseAmountInput(raw) ?? 0 };
      if (mode === "percent") {
        // Centésimas de punto: 33,5 % => 3350.
        const percent = parseAmountInput(raw);
        return { personId, value: percent === null ? 0 : Math.round(percent) };
      }
      const weight = Number.parseInt(raw, 10);
      // Sin peso escrito se asume una parte, que es lo que espera cualquiera.
      return { personId, value: Number.isFinite(weight) ? weight : 1 };
    });
  }, [participants, values, mode]);

  /* Previsualización del reparto, calculada por Rust. */
  const [preview, setPreview] = useState<Record<string, Cents>>({});

  useEffect(() => {
    if (amountCents === null || participants.length === 0 || !payerId) {
      setPreview({});
      return;
    }
    const expense: ExpenseInput = {
      id: "preview",
      amountCents,
      paidBy: [{ personId: payerId, amountCents }],
      mode,
      splits: shares,
    };

    let current = true;
    computeGroup(participants, [expense], [])
      .then((report) => {
        if (!current) return;
        setPreview(
          Object.fromEntries(report.balances.map((balance) => [balance.personId, balance.owedCents])),
        );
      })
      .catch((error) => console.error("No se pudo previsualizar el reparto", error));
    return () => {
      current = false;
    };
  }, [amountCents, participants, payerId, mode, shares]);

  const submit = () => {
    if (amountCents === null || amountCents === 0) {
      toast("Falta el importe", "warning");
      return;
    }
    if (!description.trim()) {
      toast("Falta el concepto", "warning");
      return;
    }
    if (participants.length === 0) {
      toast("Elige entre quién se reparte", "warning");
      return;
    }
    if (!payerId) {
      toast("Elige quién ha pagado", "warning");
      return;
    }

    onSubmit({
      description: description.trim(),
      // Los gastos de grupo se guardan en positivo: aquí no hay ingresos, todo
      // es dinero que alguien ha puesto.
      amountCents: Math.abs(amountCents),
      date,
      payerId,
      mode,
      shares,
      categoryId: categoryId || null,
    });
  };

  const valueLabel =
    mode === "exact" ? "Importe" : mode === "percent" ? "Porcentaje" : "Partes";

  return (
    <div className="dialog-body form">
      <h2 className="dialog-title">{initial ? "Editar gasto" : "Nuevo gasto"}</h2>

      <Field label="Concepto">
        <JInput
          value={description}
          onValueChange={setDescription}
          placeholder="Cena, alquiler, gasolina..."
        />
      </Field>

      <div className="form__row">
        <Field label="Importe total">
          <AmountField cents={amountCents} onChange={setAmountCents} />
        </Field>
        <DateField label="Fecha" value={date} onChange={setDate} />
      </div>

      <Field label="Quién ha pagado">
        <JSelect
          value={payerId}
          onValueChange={setPayerId}
          placeholder="Elige a alguien"
          options={members.map((member) => ({
            value: member.id,
            label: `${member.emoji} ${member.name}`,
          }))}
        />
      </Field>

      <Field label="Categoría (opcional)">
        <JSelect
          value={categoryId}
          onValueChange={setCategoryId}
          placeholder="Sin categoría"
          options={categories.map((category) => ({
            value: category.id,
            label: `${category.emoji} ${category.name}`,
          }))}
        />
      </Field>

      <Field label="Cómo se reparte">
        <JSegmented
          value={mode}
          onValueChange={(next) => setMode(next as SplitMode)}
          options={MODES}
          label="Modo de reparto"
        />
      </Field>

      <Field label="Entre quién">
        <div className="stack--tight stack">
          {members.map((member) => {
            const included = participants.includes(member.id);
            return (
              <div className="row" key={member.id} style={{ gap: 10 }}>
                <span className="grow">
                  <JCheckbox
                    checked={included}
                    onCheckedChange={(checked) =>
                      setParticipants((current) =>
                        checked
                          ? [...current, member.id]
                          : current.filter((id) => id !== member.id),
                      )
                    }
                  >
                    {member.emoji} {member.name}
                  </JCheckbox>
                </span>

                {included && mode !== "equal" && (
                  <span style={{ width: 108, flex: "none" }}>
                    <JInput
                      size="small"
                      label={`${valueLabel} de ${member.name}`}
                      value={values[member.id] ?? ""}
                      inputMode={mode === "shares" ? "numeric" : "decimal"}
                      placeholder={mode === "shares" ? "1" : "0"}
                      onValueChange={(next) =>
                        setValues((current) => ({ ...current, [member.id]: next }))
                      }
                    />
                  </span>
                )}

                {included && (
                  <span className="amount small muted" style={{ width: 78, textAlign: "end" }}>
                    {preview[member.id] === undefined ? "—" : formatEur(preview[member.id])}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </Field>

      {mode === "exact" && amountCents !== null && (
        <ExactSumHint amountCents={amountCents} shares={shares} />
      )}

      <div className="form__actions">
        <JButton variant="platinum" onClick={onCancel}>
          Cancelar
        </JButton>
        <JButton onClick={submit}>{initial ? "Guardar" : "Añadir"}</JButton>
      </div>
    </div>
  );
}

/**
 * Avisa cuando los importes exactos no cuadran con el total.
 *
 * Rust reparte la diferencia igualmente para no descuadrar el grupo, pero es
 * mejor decirlo antes de guardar que dejar que aparezca como aviso después.
 */
function ExactSumHint({
  amountCents,
  shares,
}: {
  amountCents: Cents;
  shares: { personId: string; value: number }[];
}) {
  const sum = shares.reduce((total, share) => total + share.value, 0);
  const diff = Math.abs(amountCents) - sum;
  if (diff === 0) return null;
  return (
    <p className="small" style={{ color: "var(--jelly-color-background-amber)" }}>
      Los importes suman {formatEur(sum)} y el gasto es de {formatEur(Math.abs(amountCents))}:{" "}
      {diff > 0 ? `faltan ${formatEur(diff)}` : `sobran ${formatEur(-diff)}`}. La diferencia se
      repartirá entre los participantes.
    </p>
  );
}
