//! Reparto de gastos de grupo y liquidación de deudas.
//!
//! El frontend guarda los gastos; este módulo es el que decide quién debe qué.
//! Vive en Rust porque es la parte donde un error de redondeo o de signo se
//! traduce en que a alguien se le reclame dinero que no debe.

use serde::{Deserialize, Serialize};

use crate::money::{split_by_weights, split_equally, Cents};

/// Cómo se reparte un gasto entre los participantes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SplitMode {
    /// A partes iguales entre todos los participantes.
    Equal,
    /// Cada uno pone una cantidad exacta (en céntimos).
    Exact,
    /// Por partes/pesos: 2 partes para quien duerme en la habitación doble, etc.
    Shares,
    /// Por porcentaje, en centésimas de punto (30% => 3000).
    Percent,
}

/// Un participante en el reparto de un gasto.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitInput {
    pub person_id: String,
    /// Su significado depende del `SplitMode`: céntimos en `Exact`, pesos en
    /// `Shares`, centésimas de punto en `Percent`, ignorado en `Equal`.
    #[serde(default)]
    pub value: i64,
}

/// Quién puso el dinero. Se permite más de uno para gastos pagados a medias.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaymentInput {
    pub person_id: String,
    pub amount_cents: Cents,
}

/// Un gasto del grupo, tal y como lo manda el frontend.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpenseInput {
    pub id: String,
    pub amount_cents: Cents,
    /// Quién adelantó el dinero.
    pub paid_by: Vec<PaymentInput>,
    pub mode: SplitMode,
    /// Entre quiénes se reparte.
    pub splits: Vec<SplitInput>,
}

/// Un pago entre dos personas para saldar deuda ya realizado.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettlementInput {
    pub from_person_id: String,
    pub to_person_id: String,
    pub amount_cents: Cents,
}

/// Situación de una persona en el grupo.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersonBalance {
    pub person_id: String,
    /// Lo que ha adelantado en gastos.
    pub paid_cents: Cents,
    /// Lo que le corresponde pagar según los repartos.
    pub owed_cents: Cents,
    /// Lo que ya ha pagado (o recibido) en liquidaciones.
    pub settled_cents: Cents,
    /// `paid + settled - owed`. Positivo: le deben. Negativo: debe.
    pub net_cents: Cents,
}

/// Una transferencia sugerida para dejar el grupo a cero.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Transfer {
    pub from_person_id: String,
    pub to_person_id: String,
    pub amount_cents: Cents,
}

/// Un gasto cuyo reparto no cuadra con su importe.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitWarning {
    pub expense_id: String,
    pub message: String,
}

/// Resultado completo del cálculo de un grupo.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupReport {
    pub balances: Vec<PersonBalance>,
    pub transfers: Vec<Transfer>,
    pub total_spent_cents: Cents,
    /// Gastos mal cuadrados: se calculan igual, pero avisamos.
    pub warnings: Vec<SplitWarning>,
}

/// Reparte un gasto entre sus participantes según el modo elegido.
///
/// Devuelve un importe por participante, en el mismo orden que `splits`, cuya
/// suma es siempre exactamente `amount_cents`.
pub fn shares_for(expense: &ExpenseInput) -> Vec<Cents> {
    let n = expense.splits.len();
    if n == 0 {
        return Vec::new();
    }

    match expense.mode {
        SplitMode::Equal => split_equally(expense.amount_cents, n),
        SplitMode::Shares | SplitMode::Percent => {
            let weights: Vec<i64> = expense.splits.iter().map(|s| s.value.max(0)).collect();
            split_by_weights(expense.amount_cents, &weights)
        }
        SplitMode::Exact => {
            // Los importes exactos se respetan tal cual. Si no suman el total,
            // la diferencia se reparte para no descuadrar el grupo, y avisamos
            // por separado en `warnings`.
            let mut shares: Vec<Cents> = expense.splits.iter().map(|s| s.value).collect();
            let sum: Cents = shares.iter().sum();
            let diff = expense.amount_cents - sum;
            if diff != 0 {
                let spread = split_equally(diff, n);
                for (share, extra) in shares.iter_mut().zip(spread) {
                    *share += extra;
                }
            }
            shares
        }
    }
}

/// Calcula saldos y transferencias sugeridas para un grupo.
pub fn compute_group(
    member_ids: &[String],
    expenses: &[ExpenseInput],
    settlements: &[SettlementInput],
) -> GroupReport {
    use std::collections::HashMap;

    let mut paid: HashMap<&str, Cents> = HashMap::new();
    let mut owed: HashMap<&str, Cents> = HashMap::new();
    let mut settled: HashMap<&str, Cents> = HashMap::new();
    for id in member_ids {
        paid.insert(id.as_str(), 0);
        owed.insert(id.as_str(), 0);
        settled.insert(id.as_str(), 0);
    }

    let mut warnings = Vec::new();
    let mut total_spent: Cents = 0;

    for expense in expenses {
        total_spent += expense.amount_cents;

        let payments_total: Cents = expense.paid_by.iter().map(|p| p.amount_cents).sum();
        if payments_total != expense.amount_cents {
            warnings.push(SplitWarning {
                expense_id: expense.id.clone(),
                message: format!(
                    "Lo pagado ({}) no coincide con el importe del gasto ({}).",
                    format_cents(payments_total),
                    format_cents(expense.amount_cents)
                ),
            });
        }
        for payment in &expense.paid_by {
            *paid.entry(payment.person_id.as_str()).or_insert(0) += payment.amount_cents;
        }

        if expense.splits.is_empty() {
            warnings.push(SplitWarning {
                expense_id: expense.id.clone(),
                message: "El gasto no tiene participantes, no se reparte.".to_string(),
            });
            continue;
        }

        if expense.mode == SplitMode::Exact {
            let sum: Cents = expense.splits.iter().map(|s| s.value).sum();
            if sum != expense.amount_cents {
                warnings.push(SplitWarning {
                    expense_id: expense.id.clone(),
                    message: format!(
                        "Los importes exactos suman {} pero el gasto es de {}. Se ha repartido la diferencia.",
                        format_cents(sum),
                        format_cents(expense.amount_cents)
                    ),
                });
            }
        }

        for (split, share) in expense.splits.iter().zip(shares_for(expense)) {
            *owed.entry(split.person_id.as_str()).or_insert(0) += share;
        }
    }

    for s in settlements {
        // Quien paga reduce su deuda; quien cobra reduce lo que le deben.
        *settled.entry(s.from_person_id.as_str()).or_insert(0) += s.amount_cents;
        *settled.entry(s.to_person_id.as_str()).or_insert(0) -= s.amount_cents;
    }

    // Puede haber gente que aparezca en gastos sin estar en `member_ids`.
    let mut all_ids: Vec<&str> = member_ids.iter().map(|s| s.as_str()).collect();
    for key in paid.keys().chain(owed.keys()).chain(settled.keys()) {
        if !all_ids.contains(key) {
            all_ids.push(key);
        }
    }

    let mut balances: Vec<PersonBalance> = all_ids
        .iter()
        .map(|id| {
            let p = *paid.get(*id).unwrap_or(&0);
            let o = *owed.get(*id).unwrap_or(&0);
            let s = *settled.get(*id).unwrap_or(&0);
            PersonBalance {
                person_id: (*id).to_string(),
                paid_cents: p,
                owed_cents: o,
                settled_cents: s,
                net_cents: p + s - o,
            }
        })
        .collect();

    balances.sort_by(|a, b| b.net_cents.cmp(&a.net_cents).then(a.person_id.cmp(&b.person_id)));

    let transfers = settle(&balances);

    GroupReport {
        balances,
        transfers,
        total_spent_cents: total_spent,
        warnings,
    }
}

/// Propone el menor número de transferencias que deja todos los saldos a cero.
///
/// Estrategia voraz: se empareja al que más debe con al que más se le debe.
/// No siempre da el mínimo absoluto (es un problema NP-difícil), pero nunca
/// pasa de `n - 1` transferencias y en grupos reales acierta o se queda a una.
pub fn settle(balances: &[PersonBalance]) -> Vec<Transfer> {
    let mut creditors: Vec<(&str, Cents)> = balances
        .iter()
        .filter(|b| b.net_cents > 0)
        .map(|b| (b.person_id.as_str(), b.net_cents))
        .collect();
    let mut debtors: Vec<(&str, Cents)> = balances
        .iter()
        .filter(|b| b.net_cents < 0)
        .map(|b| (b.person_id.as_str(), -b.net_cents))
        .collect();

    // Mayor primero; el id desempata para que el resultado sea reproducible.
    creditors.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(b.0)));
    debtors.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(b.0)));

    let mut transfers = Vec::new();
    let mut i = 0;
    let mut j = 0;

    while i < debtors.len() && j < creditors.len() {
        let amount = debtors[i].1.min(creditors[j].1);
        if amount > 0 {
            transfers.push(Transfer {
                from_person_id: debtors[i].0.to_string(),
                to_person_id: creditors[j].0.to_string(),
                amount_cents: amount,
            });
            debtors[i].1 -= amount;
            creditors[j].1 -= amount;
        }
        if debtors[i].1 == 0 {
            i += 1;
        }
        if creditors[j].1 == 0 {
            j += 1;
        }
    }

    transfers
}

/// Formatea céntimos como euros con coma decimal, para los mensajes de aviso.
fn format_cents(cents: Cents) -> String {
    let sign = if cents < 0 { "-" } else { "" };
    let abs = cents.abs();
    format!("{sign}{},{:02} €", abs / 100, abs % 100)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn person(id: &str) -> String {
        id.to_string()
    }

    fn equal_expense(id: &str, amount: Cents, payer: &str, members: &[&str]) -> ExpenseInput {
        ExpenseInput {
            id: id.to_string(),
            amount_cents: amount,
            paid_by: vec![PaymentInput {
                person_id: payer.to_string(),
                amount_cents: amount,
            }],
            mode: SplitMode::Equal,
            splits: members
                .iter()
                .map(|m| SplitInput {
                    person_id: m.to_string(),
                    value: 0,
                })
                .collect(),
        }
    }

    #[test]
    fn one_payer_three_people() {
        let members = vec![person("ana"), person("bea"), person("carlos")];
        let expenses = vec![equal_expense("e1", 3000, "ana", &["ana", "bea", "carlos"])];
        let report = compute_group(&members, &expenses, &[]);

        let ana = report.balances.iter().find(|b| b.person_id == "ana").unwrap();
        assert_eq!(ana.paid_cents, 3000);
        assert_eq!(ana.owed_cents, 1000);
        assert_eq!(ana.net_cents, 2000);

        // Dos transferencias de 10 € hacia Ana.
        assert_eq!(report.transfers.len(), 2);
        assert!(report.transfers.iter().all(|t| t.to_person_id == "ana" && t.amount_cents == 1000));
        assert!(report.warnings.is_empty());
    }

    #[test]
    fn balances_always_sum_to_zero() {
        let members = vec![person("ana"), person("bea"), person("carlos")];
        let expenses = vec![
            equal_expense("e1", 1000, "ana", &["ana", "bea", "carlos"]),
            equal_expense("e2", 777, "bea", &["ana", "bea"]),
            equal_expense("e3", 1, "carlos", &["ana", "bea", "carlos"]),
        ];
        let report = compute_group(&members, &expenses, &[]);
        assert_eq!(report.balances.iter().map(|b| b.net_cents).sum::<Cents>(), 0);
    }

    #[test]
    fn transfers_cancel_all_balances() {
        let members = vec![person("a"), person("b"), person("c"), person("d")];
        let expenses = vec![
            equal_expense("e1", 5000, "a", &["a", "b", "c", "d"]),
            equal_expense("e2", 1234, "b", &["b", "c"]),
            equal_expense("e3", 999, "d", &["a", "d"]),
        ];
        let report = compute_group(&members, &expenses, &[]);

        // Aplicar las transferencias sugeridas debe dejar a todos a cero.
        let mut net: std::collections::HashMap<&str, Cents> =
            report.balances.iter().map(|b| (b.person_id.as_str(), b.net_cents)).collect();
        for t in &report.transfers {
            *net.get_mut(t.from_person_id.as_str()).unwrap() += t.amount_cents;
            *net.get_mut(t.to_person_id.as_str()).unwrap() -= t.amount_cents;
        }
        assert!(net.values().all(|v| *v == 0), "quedaron saldos: {net:?}");

        // Nunca más de n-1 transferencias.
        assert!(report.transfers.len() <= members.len() - 1);
    }

    #[test]
    fn settlement_clears_the_debt() {
        let members = vec![person("ana"), person("bea")];
        let expenses = vec![equal_expense("e1", 1000, "ana", &["ana", "bea"])];
        let settlements = vec![SettlementInput {
            from_person_id: "bea".to_string(),
            to_person_id: "ana".to_string(),
            amount_cents: 500,
        }];
        let report = compute_group(&members, &expenses, &settlements);
        assert!(report.transfers.is_empty());
        assert!(report.balances.iter().all(|b| b.net_cents == 0));
    }

    #[test]
    fn shares_mode_weights_correctly() {
        let expense = ExpenseInput {
            id: "e".into(),
            amount_cents: 3000,
            paid_by: vec![PaymentInput { person_id: "ana".into(), amount_cents: 3000 }],
            mode: SplitMode::Shares,
            splits: vec![
                SplitInput { person_id: "ana".into(), value: 2 },
                SplitInput { person_id: "bea".into(), value: 1 },
            ],
        };
        assert_eq!(shares_for(&expense), vec![2000, 1000]);
    }

    #[test]
    fn exact_mode_that_does_not_add_up_warns_but_stays_balanced() {
        let members = vec![person("ana"), person("bea")];
        let expenses = vec![ExpenseInput {
            id: "e".into(),
            amount_cents: 1000,
            paid_by: vec![PaymentInput { person_id: "ana".into(), amount_cents: 1000 }],
            mode: SplitMode::Exact,
            // Suman 900, faltan 100.
            splits: vec![
                SplitInput { person_id: "ana".into(), value: 400 },
                SplitInput { person_id: "bea".into(), value: 500 },
            ],
        }];
        let report = compute_group(&members, &expenses, &[]);
        assert_eq!(report.warnings.len(), 1);
        assert_eq!(report.balances.iter().map(|b| b.net_cents).sum::<Cents>(), 0);
        assert_eq!(report.balances.iter().map(|b| b.owed_cents).sum::<Cents>(), 1000);
    }

    #[test]
    fn mismatched_payment_total_warns() {
        let members = vec![person("ana"), person("bea")];
        let expenses = vec![ExpenseInput {
            id: "e".into(),
            amount_cents: 1000,
            paid_by: vec![PaymentInput { person_id: "ana".into(), amount_cents: 900 }],
            mode: SplitMode::Equal,
            splits: vec![
                SplitInput { person_id: "ana".into(), value: 0 },
                SplitInput { person_id: "bea".into(), value: 0 },
            ],
        }];
        let report = compute_group(&members, &expenses, &[]);
        assert_eq!(report.warnings.len(), 1);
    }

    #[test]
    fn empty_group_is_not_an_error() {
        let report = compute_group(&[], &[], &[]);
        assert!(report.balances.is_empty());
        assert!(report.transfers.is_empty());
        assert_eq!(report.total_spent_cents, 0);
    }
}
