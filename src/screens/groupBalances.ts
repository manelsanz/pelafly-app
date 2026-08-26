/**
 * Mi saldo en cada grupo, en una sola pasada.
 *
 * El resumen necesita "lo que me deben" y "lo que debo" sumando todos los
 * grupos, y eso pasa por liquidar cada grupo por separado: los saldos no se
 * pueden sumar sin repartir antes cada gasto.
 */
import { useEffect, useState } from "react";

import { computeGroup } from "../lib/api";
import { toExpenseInput, toSettlementInput } from "../lib/hooks";
import { useStore } from "../store/useStore";

/** Saldo neto propio por id de grupo. Positivo: te deben. */
export function useAllGroupBalances(): Record<string, number> {
  const groups = useStore((state) => state.groups);
  const expenses = useStore((state) => state.expenses);
  const settlements = useStore((state) => state.settlements);
  const myPersonId = useStore((state) => state.settings.myPersonId);

  const [balances, setBalances] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!myPersonId) {
      setBalances({});
      return;
    }

    let current = true;
    const liveGroups = Object.values(groups).filter((group) => !group.deletedAt);

    Promise.all(
      liveGroups.map(async (group) => {
        const groupExpenses = Object.values(expenses)
          .filter((expense) => expense.groupId === group.id && !expense.deletedAt)
          .map(toExpenseInput);
        const groupSettlements = Object.values(settlements)
          .filter((settlement) => settlement.groupId === group.id && !settlement.deletedAt)
          .map(toSettlementInput);

        const report = await computeGroup(group.memberIds, groupExpenses, groupSettlements);
        const mine = report.balances.find((balance) => balance.personId === myPersonId);
        return [group.id, mine?.netCents ?? 0] as const;
      }),
    )
      .then((entries) => {
        if (current) setBalances(Object.fromEntries(entries));
      })
      .catch((error) => console.error("No se pudieron calcular los saldos", error));

    return () => {
      current = false;
    };
  }, [groups, expenses, settlements, myPersonId]);

  return balances;
}
