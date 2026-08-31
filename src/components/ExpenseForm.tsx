/**
 * Alta y edición de un gasto de grupo.
 *
 * La previsualización de "a cada uno le toca X" no se calcula aquí: se le pide
 * a Rust el mismo `compute_group` que usa la pantalla del grupo. Reimplementar
 * el reparto en TypeScript sería tener dos versiones de la misma aritmética,
 * y la que decide las deudas de verdad es la de Rust.
 */
import { useEffect, useMemo, useState } from "react";
import {
  Block,
  BlockTitle,
  Button,
  Checkbox,
  List,
  ListInput,
  ListItem,
  Segmented,
  SegmentedButton,
} from "konsta/react";

import { toast } from "../ui/toast";
import { AmountField } from "./AmountField";
import { Amount, DateField } from "./common";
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
    <>
      <List strong inset>
        <ListInput
          label="Concepto"
          value={description}
          placeholder="Cena, alquiler, gasolina..."
          onChange={(event: React.ChangeEvent<HTMLInputElement>) => setDescription(event.currentTarget.value)}
        />
        <AmountField label="Importe total" cents={amountCents} onChange={setAmountCents} />
        <DateField label="Fecha" value={date} onChange={setDate} />
        <ListInput
          label="Quién ha pagado"
          type="select"
          dropdown
          value={payerId}
          onChange={(event: React.ChangeEvent<HTMLSelectElement>) => setPayerId(event.currentTarget.value)}
        >
          <option value="" disabled>
            Elige a alguien
          </option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.emoji} {member.name}
            </option>
          ))}
        </ListInput>
        <ListInput
          label="Categoría (opcional)"
          type="select"
          dropdown
          value={categoryId}
          onChange={(event: React.ChangeEvent<HTMLSelectElement>) => setCategoryId(event.currentTarget.value)}
        >
          <option value="">Sin categoría</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.emoji} {category.name}
            </option>
          ))}
        </ListInput>
      </List>

      <BlockTitle>Cómo se reparte</BlockTitle>
      <Block>
        <Segmented rounded>
          {MODES.map((option) => (
            <SegmentedButton
              key={option.value}
              active={mode === option.value}
              onClick={() => setMode(option.value)}
            >
              {option.label}
            </SegmentedButton>
          ))}
        </Segmented>
      </Block>

      <BlockTitle>Entre quién</BlockTitle>
      <List strong inset>
        {members.map((member) => {
          const included = participants.includes(member.id);
          return (
            // `component="div"` en el Checkbox porque el propio ListItem ya es
            // un <label>: anidar otro dentro no es HTML válido.
            <ListItem
              key={member.id}
              label
              title={`${member.emoji} ${member.name}`}
              media={
                <Checkbox
                  component="div"
                  checked={included}
                  onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
                    const { checked } = event.currentTarget;
                    setParticipants((current) =>
                      checked
                        ? [...current, member.id]
                        : current.filter((id) => id !== member.id),
                    );
                  }}
                />
              }
              after={
                included ? (
                  <span className="flex flex-col items-end gap-1">
                    {mode !== "equal" && (
                      <input
                        className="value-input"
                        aria-label={`${valueLabel} de ${member.name}`}
                        value={values[member.id] ?? ""}
                        inputMode={mode === "shares" ? "numeric" : "decimal"}
                        placeholder={mode === "shares" ? "1" : "0"}
                        onChange={(event) =>
                          setValues((current) => ({
                            ...current,
                            [member.id]: event.currentTarget.value,
                          }))
                        }
                      />
                    )}
                    <Amount tone="muted">
                      <span className="text-xs">
                        {preview[member.id] === undefined ? "—" : formatEur(preview[member.id])}
                      </span>
                    </Amount>
                  </span>
                ) : undefined
              }
            />
          );
        })}
      </List>

      {mode === "exact" && amountCents !== null && (
        <ExactSumHint amountCents={amountCents} shares={shares} />
      )}

      <Block className="flex gap-2.5">
        <Button tonal rounded large onClick={onCancel}>
          Cancelar
        </Button>
        <Button rounded large onClick={submit}>
          {initial ? "Guardar" : "Añadir"}
        </Button>
      </Block>
    </>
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
    <Block className="text-warning text-xs">
      Los importes suman {formatEur(sum)} y el gasto es de {formatEur(Math.abs(amountCents))}:{" "}
      {diff > 0 ? `faltan ${formatEur(diff)}` : `sobran ${formatEur(-diff)}`}. La diferencia se
      repartirá entre los participantes.
    </Block>
  );
}
