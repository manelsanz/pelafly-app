//! Agregación de movimientos personales: qué entra, qué sale y en qué.
//!
//! Está en Rust para que recalcular años enteros de movimientos al cambiar un
//! filtro no bloquee la interfaz.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use crate::money::Cents;

/// Un movimiento personal, tal y como lo manda el frontend.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TxInput {
    pub id: String,
    /// Fecha en ISO `YYYY-MM-DD`.
    pub date: String,
    /// Negativo = gasto, positivo = ingreso.
    pub amount_cents: Cents,
    #[serde(default)]
    pub category_id: Option<String>,
    #[serde(default)]
    pub account_id: Option<String>,
    #[serde(default)]
    pub description: String,
    /// Movimientos marcados como excluidos no cuentan en los totales
    /// (traspasos entre tus propias cuentas, por ejemplo).
    #[serde(default)]
    pub excluded: bool,
}

/// Filtros para el informe.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportQuery {
    /// Fecha ISO inclusive.
    #[serde(default)]
    pub from: Option<String>,
    /// Fecha ISO inclusive.
    #[serde(default)]
    pub to: Option<String>,
    #[serde(default)]
    pub account_ids: Option<Vec<String>>,
    #[serde(default)]
    pub category_ids: Option<Vec<String>>,
    /// Cuántos gastos individuales más grandes devolver.
    #[serde(default)]
    pub top_expenses: Option<usize>,
}

/// Resumen de un mes concreto.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonthSummary {
    /// `YYYY-MM`.
    pub month: String,
    pub income_cents: Cents,
    /// Positivo: cuánto se ha gastado.
    pub expense_cents: Cents,
    pub net_cents: Cents,
    pub count: usize,
}

/// Resumen por categoría.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CategorySummary {
    /// `None` = sin categorizar.
    pub category_id: Option<String>,
    pub income_cents: Cents,
    /// Positivo.
    pub expense_cents: Cents,
    pub count: usize,
    /// Porcentaje del gasto total, en puntos básicos (25% => 2500).
    pub share_bp: i64,
}

/// Un gasto concreto, para la lista de "dónde se ha ido el dinero".
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TopExpense {
    pub id: String,
    pub date: String,
    pub description: String,
    /// Positivo.
    pub amount_cents: Cents,
    pub category_id: Option<String>,
}

/// Informe completo del periodo.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PeriodReport {
    /// Meses con movimiento, en orden cronológico y sin huecos intermedios.
    pub months: Vec<MonthSummary>,
    /// Categorías ordenadas de más gasto a menos.
    pub by_category: Vec<CategorySummary>,
    pub income_cents: Cents,
    /// Positivo.
    pub expense_cents: Cents,
    pub net_cents: Cents,
    /// Gasto medio por mes con movimiento.
    pub avg_monthly_expense_cents: Cents,
    pub top_expenses: Vec<TopExpense>,
    pub transaction_count: usize,
    /// Movimientos ignorados por estar marcados como excluidos.
    pub excluded_count: usize,
}

/// Presupuesto mensual asignado a una categoría.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Budget {
    pub category_id: String,
    /// Límite mensual, positivo.
    pub limit_cents: Cents,
}

/// Cómo va una categoría respecto a su presupuesto.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BudgetStatus {
    pub category_id: String,
    pub limit_cents: Cents,
    /// Positivo.
    pub spent_cents: Cents,
    /// Positivo si queda margen, negativo si se ha pasado.
    pub remaining_cents: Cents,
    /// Consumido en puntos básicos (110% => 11000).
    pub used_bp: i64,
    pub over_budget: bool,
}

/// `YYYY-MM` a partir de una fecha ISO, sin parsear de verdad.
///
/// Las fechas entran ya normalizadas desde el importador o desde un
/// `<input type="date">`, así que basta con recortar.
fn month_of(date: &str) -> Option<&str> {
    if date.len() >= 7 && date.as_bytes()[4] == b'-' {
        Some(&date[..7])
    } else {
        None
    }
}

/// ¿Pasa este movimiento los filtros?
fn matches(tx: &TxInput, q: &ReportQuery) -> bool {
    if let Some(from) = &q.from {
        if tx.date.as_str() < from.as_str() {
            return false;
        }
    }
    if let Some(to) = &q.to {
        if tx.date.as_str() > to.as_str() {
            return false;
        }
    }
    if let Some(accounts) = &q.account_ids {
        match &tx.account_id {
            Some(a) if accounts.contains(a) => {}
            _ => return false,
        }
    }
    if let Some(categories) = &q.category_ids {
        match &tx.category_id {
            Some(c) if categories.contains(c) => {}
            _ => return false,
        }
    }
    true
}

/// Rellena los meses sin movimiento entre el primero y el último.
///
/// Sin esto, una gráfica mensual se saltaría agosto y daría la impresión de que
/// ese mes no existió, en vez de que no hubo gastos.
fn fill_month_gaps(months: &mut Vec<MonthSummary>) {
    if months.len() < 2 {
        return;
    }
    months.sort_by(|a, b| a.month.cmp(&b.month));

    let parse = |m: &str| -> Option<(i32, u32)> {
        let (y, mo) = m.split_once('-')?;
        Some((y.parse().ok()?, mo.parse().ok()?))
    };

    let Some((mut y, mut mo)) = parse(&months[0].month) else {
        return;
    };
    let Some((end_y, end_mo)) = parse(&months[months.len() - 1].month) else {
        return;
    };

    let mut filled = Vec::with_capacity(months.len());
    let mut i = 0;
    loop {
        let key = format!("{y:04}-{mo:02}");
        if i < months.len() && months[i].month == key {
            filled.push(months[i].clone());
            i += 1;
        } else {
            filled.push(MonthSummary {
                month: key,
                income_cents: 0,
                expense_cents: 0,
                net_cents: 0,
                count: 0,
            });
        }
        if (y, mo) == (end_y, end_mo) {
            break;
        }
        mo += 1;
        if mo > 12 {
            mo = 1;
            y += 1;
        }
        // Cortafuegos por si llegan fechas absurdas desde un fichero raro.
        if filled.len() > 1200 {
            break;
        }
    }

    *months = filled;
}

/// Calcula el informe del periodo.
pub fn summarize(transactions: &[TxInput], query: &ReportQuery) -> PeriodReport {
    let mut months: HashMap<String, MonthSummary> = HashMap::new();
    let mut categories: HashMap<Option<String>, CategorySummary> = HashMap::new();
    let mut income: Cents = 0;
    let mut expense: Cents = 0;
    let mut count = 0usize;
    let mut excluded_count = 0usize;
    let mut expenses_list: Vec<TopExpense> = Vec::new();

    for tx in transactions {
        if !matches(tx, query) {
            continue;
        }
        if tx.excluded {
            excluded_count += 1;
            continue;
        }
        count += 1;

        // El gasto se guarda en positivo en todos los agregados: es lo que se
        // quiere pintar en una barra y comparar con un presupuesto.
        let (inc, exp) = if tx.amount_cents >= 0 {
            (tx.amount_cents, 0)
        } else {
            (0, -tx.amount_cents)
        };
        income += inc;
        expense += exp;

        if let Some(m) = month_of(&tx.date) {
            let entry = months.entry(m.to_string()).or_insert_with(|| MonthSummary {
                month: m.to_string(),
                income_cents: 0,
                expense_cents: 0,
                net_cents: 0,
                count: 0,
            });
            entry.income_cents += inc;
            entry.expense_cents += exp;
            entry.net_cents += tx.amount_cents;
            entry.count += 1;
        }

        let entry = categories
            .entry(tx.category_id.clone())
            .or_insert_with(|| CategorySummary {
                category_id: tx.category_id.clone(),
                income_cents: 0,
                expense_cents: 0,
                count: 0,
                share_bp: 0,
            });
        entry.income_cents += inc;
        entry.expense_cents += exp;
        entry.count += 1;

        if exp > 0 {
            expenses_list.push(TopExpense {
                id: tx.id.clone(),
                date: tx.date.clone(),
                description: tx.description.clone(),
                amount_cents: exp,
                category_id: tx.category_id.clone(),
            });
        }
    }

    let mut months: Vec<MonthSummary> = months.into_values().collect();
    let months_with_activity = months.len() as i64;
    fill_month_gaps(&mut months);

    let mut by_category: Vec<CategorySummary> = categories.into_values().collect();
    for c in &mut by_category {
        c.share_bp = if expense > 0 {
            (c.expense_cents.saturating_mul(10_000)) / expense
        } else {
            0
        };
    }
    // Más gasto primero; sin categoría al final a igualdad.
    by_category.sort_by(|a, b| {
        b.expense_cents
            .cmp(&a.expense_cents)
            .then_with(|| match (&a.category_id, &b.category_id) {
                (Some(x), Some(y)) => x.cmp(y),
                (Some(_), None) => std::cmp::Ordering::Less,
                (None, Some(_)) => std::cmp::Ordering::Greater,
                (None, None) => std::cmp::Ordering::Equal,
            })
    });

    let top_n = query.top_expenses.unwrap_or(10);
    expenses_list.sort_by(|a, b| b.amount_cents.cmp(&a.amount_cents).then(a.id.cmp(&b.id)));
    expenses_list.truncate(top_n);

    // La media se hace sobre meses con movimiento, no sobre los rellenados:
    // dividir por meses vacíos hundiría la media sin motivo.
    let avg = if months_with_activity > 0 {
        expense / months_with_activity
    } else {
        0
    };

    PeriodReport {
        months,
        by_category,
        income_cents: income,
        expense_cents: expense,
        net_cents: income - expense,
        avg_monthly_expense_cents: avg,
        top_expenses: expenses_list,
        transaction_count: count,
        excluded_count,
    }
}

/// Compara el gasto de un mes con los presupuestos por categoría.
pub fn budget_status(transactions: &[TxInput], budgets: &[Budget], month: &str) -> Vec<BudgetStatus> {
    let mut spent: HashMap<&str, Cents> = HashMap::new();
    for tx in transactions {
        if tx.excluded || tx.amount_cents >= 0 {
            continue;
        }
        if month_of(&tx.date) != Some(month) {
            continue;
        }
        if let Some(c) = &tx.category_id {
            *spent.entry(c.as_str()).or_insert(0) += -tx.amount_cents;
        }
    }

    let mut out: Vec<BudgetStatus> = budgets
        .iter()
        .map(|b| {
            let s = *spent.get(b.category_id.as_str()).unwrap_or(&0);
            BudgetStatus {
                category_id: b.category_id.clone(),
                limit_cents: b.limit_cents,
                spent_cents: s,
                remaining_cents: b.limit_cents - s,
                used_bp: if b.limit_cents > 0 {
                    (s.saturating_mul(10_000)) / b.limit_cents
                } else {
                    0
                },
                over_budget: s > b.limit_cents,
            }
        })
        .collect();

    // Lo más apurado primero, que es lo que interesa ver.
    out.sort_by(|a, b| b.used_bp.cmp(&a.used_bp).then(a.category_id.cmp(&b.category_id)));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tx(id: &str, date: &str, cents: Cents, cat: Option<&str>) -> TxInput {
        TxInput {
            id: id.to_string(),
            date: date.to_string(),
            amount_cents: cents,
            category_id: cat.map(String::from),
            account_id: Some("main".into()),
            description: format!("mov {id}"),
            excluded: false,
        }
    }

    #[test]
    fn splits_income_and_expense() {
        let txs = vec![
            tx("1", "2026-01-10", -5000, Some("super")),
            tx("2", "2026-01-15", 180000, Some("nomina")),
            tx("3", "2026-01-20", -7215, Some("luz")),
        ];
        let r = summarize(&txs, &ReportQuery::default());
        assert_eq!(r.income_cents, 180000);
        assert_eq!(r.expense_cents, 12215);
        assert_eq!(r.net_cents, 180000 - 12215);
        assert_eq!(r.transaction_count, 3);
    }

    #[test]
    fn groups_by_month_and_fills_gaps() {
        let txs = vec![
            tx("1", "2026-01-10", -1000, None),
            // Febrero sin nada: debe aparecer a cero.
            tx("2", "2026-03-10", -2000, None),
        ];
        let r = summarize(&txs, &ReportQuery::default());
        let names: Vec<&str> = r.months.iter().map(|m| m.month.as_str()).collect();
        assert_eq!(names, vec!["2026-01", "2026-02", "2026-03"]);
        assert_eq!(r.months[1].count, 0);
        assert_eq!(r.months[1].expense_cents, 0);
    }

    #[test]
    fn month_gaps_cross_the_year_boundary() {
        let txs = vec![
            tx("1", "2025-11-10", -1000, None),
            tx("2", "2026-02-10", -2000, None),
        ];
        let r = summarize(&txs, &ReportQuery::default());
        let names: Vec<&str> = r.months.iter().map(|m| m.month.as_str()).collect();
        assert_eq!(names, vec!["2025-11", "2025-12", "2026-01", "2026-02"]);
    }

    #[test]
    fn average_ignores_filled_empty_months() {
        let txs = vec![
            tx("1", "2026-01-10", -1000, None),
            tx("2", "2026-03-10", -3000, None),
        ];
        let r = summarize(&txs, &ReportQuery::default());
        // 40 € entre los 2 meses con movimiento, no entre los 3 pintados.
        assert_eq!(r.avg_monthly_expense_cents, 2000);
    }

    #[test]
    fn category_shares_are_relative_to_total_expense() {
        let txs = vec![
            tx("1", "2026-01-10", -7500, Some("super")),
            tx("2", "2026-01-11", -2500, Some("ocio")),
            // Los ingresos no cuentan para el reparto del gasto.
            tx("3", "2026-01-12", 100000, Some("nomina")),
        ];
        let r = summarize(&txs, &ReportQuery::default());
        let super_cat = r.by_category.iter().find(|c| c.category_id.as_deref() == Some("super")).unwrap();
        assert_eq!(super_cat.share_bp, 7500);
        let ocio = r.by_category.iter().find(|c| c.category_id.as_deref() == Some("ocio")).unwrap();
        assert_eq!(ocio.share_bp, 2500);
        // Ordenado de más gasto a menos.
        assert_eq!(r.by_category[0].category_id.as_deref(), Some("super"));
    }

    #[test]
    fn uncategorized_is_tracked_separately() {
        let txs = vec![tx("1", "2026-01-10", -1000, None)];
        let r = summarize(&txs, &ReportQuery::default());
        assert_eq!(r.by_category.len(), 1);
        assert_eq!(r.by_category[0].category_id, None);
    }

    #[test]
    fn excluded_transactions_do_not_count() {
        let mut t = tx("1", "2026-01-10", -50000, Some("traspaso"));
        t.excluded = true;
        let txs = vec![t, tx("2", "2026-01-11", -1000, Some("super"))];
        let r = summarize(&txs, &ReportQuery::default());
        assert_eq!(r.expense_cents, 1000);
        assert_eq!(r.excluded_count, 1);
        assert_eq!(r.transaction_count, 1);
    }

    #[test]
    fn date_range_filters() {
        let txs = vec![
            tx("1", "2025-12-31", -1000, None),
            tx("2", "2026-01-01", -2000, None),
            tx("3", "2026-01-31", -3000, None),
            tx("4", "2026-02-01", -4000, None),
        ];
        let q = ReportQuery {
            from: Some("2026-01-01".into()),
            to: Some("2026-01-31".into()),
            ..Default::default()
        };
        let r = summarize(&txs, &q);
        assert_eq!(r.transaction_count, 2);
        assert_eq!(r.expense_cents, 5000);
    }

    #[test]
    fn top_expenses_are_the_biggest_ones() {
        let txs = vec![
            tx("1", "2026-01-10", -1000, None),
            tx("2", "2026-01-11", -9000, None),
            tx("3", "2026-01-12", -5000, None),
            tx("4", "2026-01-13", 99999, None),
        ];
        let q = ReportQuery { top_expenses: Some(2), ..Default::default() };
        let r = summarize(&txs, &q);
        assert_eq!(r.top_expenses.len(), 2);
        assert_eq!(r.top_expenses[0].id, "2");
        assert_eq!(r.top_expenses[1].id, "3");
        // Se devuelven en positivo.
        assert!(r.top_expenses.iter().all(|e| e.amount_cents > 0));
    }

    #[test]
    fn budget_flags_overspending() {
        let txs = vec![
            tx("1", "2026-01-10", -12000, Some("super")),
            tx("2", "2026-01-20", -3000, Some("super")),
            tx("3", "2026-02-01", -50000, Some("super")), // otro mes, no cuenta
            tx("4", "2026-01-15", -2000, Some("ocio")),
        ];
        let budgets = vec![
            Budget { category_id: "super".into(), limit_cents: 10000 },
            Budget { category_id: "ocio".into(), limit_cents: 10000 },
        ];
        let status = budget_status(&txs, &budgets, "2026-01");

        let s = status.iter().find(|s| s.category_id == "super").unwrap();
        assert_eq!(s.spent_cents, 15000);
        assert_eq!(s.remaining_cents, -5000);
        assert_eq!(s.used_bp, 15000);
        assert!(s.over_budget);

        let o = status.iter().find(|s| s.category_id == "ocio").unwrap();
        assert!(!o.over_budget);
        assert_eq!(o.remaining_cents, 8000);

        // El más apurado primero.
        assert_eq!(status[0].category_id, "super");
    }

    #[test]
    fn empty_input_is_a_valid_empty_report() {
        let r = summarize(&[], &ReportQuery::default());
        assert!(r.months.is_empty());
        assert!(r.by_category.is_empty());
        assert_eq!(r.net_cents, 0);
        assert_eq!(r.avg_monthly_expense_cents, 0);
    }
}
