/**
 * Campo de importe.
 *
 * Mantiene el texto que teclea el usuario tal cual y avisa aparte del valor en
 * céntimos ya interpretado. Guardar solo los céntimos obligaría a reformatear
 * en cada pulsación y no dejaría escribir "12," para seguir por los decimales.
 */
import { useEffect, useState } from "react";
import { ListInput } from "konsta/react";

import { centsToInput, parseAmountInput, type Cents } from "../lib/money";

export function AmountField({
  label,
  cents,
  onChange,
  placeholder = "0,00",
}: {
  label?: string;
  /** Valor actual, o `null` mientras no haya un importe válido. */
  cents: Cents | null;
  onChange: (cents: Cents | null) => void;
  placeholder?: string;
}) {
  const [text, setText] = useState(cents === null ? "" : centsToInput(cents));

  // Si el importe cambia desde fuera (al abrir un gasto para editarlo, o al
  // repartir el total entre participantes), se refresca el texto. Se compara
  // contra el valor ya interpretado para no pisar lo que se está escribiendo.
  useEffect(() => {
    const parsed = parseAmountInput(text);
    if (cents === null && text === "") return;
    if (parsed !== cents) setText(cents === null ? "" : centsToInput(cents));
    // `text` queda fuera a propósito: este efecto solo reacciona a `cents`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cents]);

  return (
    <ListInput
      label={label}
      value={text}
      placeholder={placeholder}
      // `decimal` abre el teclado numérico con separador en iOS y Android.
      inputMode="decimal"
      onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
        const next = event.currentTarget.value;
        setText(next);
        onChange(parseAmountInput(next));
      }}
    />
  );
}
