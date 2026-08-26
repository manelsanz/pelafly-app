//! Backend de Pelafly.
//!
//! Los datos viven de momento en el frontend (Zustand). Rust es aquí el motor
//! de cálculo: reparto de gastos, liquidación de deudas, importación de
//! extractos bancarios y agregación de movimientos. Es la parte donde interesa
//! tener tests y tipos fuertes, porque un error de redondeo o de signo se
//! traduce en dinero mal reclamado.
//!
//! Cuando llegue la persistencia (SQLite) entrará por aquí sin tocar la UI:
//! los comandos pasarán a leer del disco en vez de recibir los datos como
//! argumento.

mod bank_import;
mod money;
mod split;
mod stats;

use bank_import::{ColumnMapping, CsvSniff, ImportResult};
use split::{ExpenseInput, GroupReport, SettlementInput};
use stats::{Budget, BudgetStatus, PeriodReport, ReportQuery, TxInput};

/// Calcula saldos y transferencias sugeridas de un grupo.
#[tauri::command]
fn compute_group(
    member_ids: Vec<String>,
    expenses: Vec<ExpenseInput>,
    settlements: Vec<SettlementInput>,
) -> GroupReport {
    split::compute_group(&member_ids, &expenses, &settlements)
}

/// Inspecciona un fichero del banco y propone cómo leerlo.
///
/// Se llama antes de importar para que el usuario confirme el mapeo de columnas.
#[tauri::command]
fn sniff_bank_file(bytes: Vec<u8>, encoding: Option<String>) -> CsvSniff {
    bank_import::sniff(&bytes, encoding.as_deref())
}

/// Importa los movimientos de un fichero del banco con el mapeo dado.
#[tauri::command]
fn import_bank_file(bytes: Vec<u8>, mapping: ColumnMapping) -> ImportResult {
    bank_import::parse(&bytes, &mapping)
}

/// Agrega movimientos personales por mes y por categoría.
#[tauri::command]
fn summarize_transactions(transactions: Vec<TxInput>, query: ReportQuery) -> PeriodReport {
    stats::summarize(&transactions, &query)
}

/// Compara el gasto de un mes (`YYYY-MM`) con los presupuestos por categoría.
#[tauri::command]
fn budget_status(
    transactions: Vec<TxInput>,
    budgets: Vec<Budget>,
    month: String,
) -> Vec<BudgetStatus> {
    stats::budget_status(&transactions, &budgets, &month)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            compute_group,
            sniff_bank_file,
            import_bank_file,
            summarize_transactions,
            budget_status,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod contract_tests {
    //! El contrato entre `src/lib/api.ts` y estos comandos.
    //!
    //! Los tests de cada módulo comprueban la aritmética. Estos comprueban algo
    //! distinto y que se rompe con facilidad: que los nombres de campo que
    //! manda el frontend son los que serde espera. Un `amountCents` que en
    //! Rust se llamase `amount_cents` sin el `rename_all` no daría error de
    //! compilación: daría importes a cero en producción.
    //!
    //! Los JSON de aquí están copiados de la forma que produce `api.ts`.

    use super::*;

    /// Los tres del grupo de ejemplo, con reparto a partes iguales.
    const GROUP_PAYLOAD: &str = r#"{
      "memberIds": ["me", "ana", "bruno"],
      "expenses": [
        {
          "id": "e1", "amountCents": 105000, "mode": "equal",
          "paidBy": [{ "personId": "me", "amountCents": 105000 }],
          "splits": [
            { "personId": "me", "value": 0 },
            { "personId": "ana", "value": 0 },
            { "personId": "bruno", "value": 0 }
          ]
        },
        {
          "id": "e2", "amountCents": 8745, "mode": "equal",
          "paidBy": [{ "personId": "ana", "amountCents": 8745 }],
          "splits": [
            { "personId": "me", "value": 0 },
            { "personId": "ana", "value": 0 },
            { "personId": "bruno", "value": 0 }
          ]
        },
        {
          "id": "e3", "amountCents": 6320, "mode": "equal",
          "paidBy": [{ "personId": "bruno", "amountCents": 6320 }],
          "splits": [
            { "personId": "me", "value": 0 },
            { "personId": "ana", "value": 0 },
            { "personId": "bruno", "value": 0 }
          ]
        },
        {
          "id": "e4", "amountCents": 3599, "mode": "equal",
          "paidBy": [{ "personId": "me", "amountCents": 3599 }],
          "splits": [
            { "personId": "me", "value": 0 },
            { "personId": "ana", "value": 0 },
            { "personId": "bruno", "value": 0 }
          ]
        }
      ],
      "settlements": []
    }"#;

    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct GroupArgs {
        member_ids: Vec<String>,
        expenses: Vec<ExpenseInput>,
        settlements: Vec<SettlementInput>,
    }

    #[test]
    fn group_payload_from_the_frontend_produces_the_right_debts() {
        let args: GroupArgs = serde_json::from_str(GROUP_PAYLOAD).expect("el JSON del front no encaja");
        let report = compute_group(args.member_ids, args.expenses, args.settlements);

        assert_eq!(report.total_spent_cents, 123_664);
        assert!(report.warnings.is_empty(), "avisos: {:?}", report.warnings);

        let net = |id: &str| {
            report
                .balances
                .iter()
                .find(|b| b.person_id == id)
                .unwrap_or_else(|| panic!("falta {id}"))
                .net_cents
        };

        // Yo he adelantado el alquiler y el internet, así que me deben.
        assert_eq!(net("me"), 67_377);
        assert_eq!(net("ana"), -32_477);
        assert_eq!(net("bruno"), -34_900);
        // Un grupo siempre suma cero: si no, hay dinero inventado o perdido.
        assert_eq!(report.balances.iter().map(|b| b.net_cents).sum::<i64>(), 0);

        // Dos pagos y los dos hacia mí.
        assert_eq!(report.transfers.len(), 2);
        assert!(report.transfers.iter().all(|t| t.to_person_id == "me"));
        assert_eq!(
            report.transfers.iter().map(|t| t.amount_cents).sum::<i64>(),
            67_377
        );
    }

    #[test]
    fn group_report_serializes_with_the_keys_the_frontend_reads() {
        let args: GroupArgs = serde_json::from_str(GROUP_PAYLOAD).unwrap();
        let report = compute_group(args.member_ids, args.expenses, args.settlements);
        let json = serde_json::to_value(&report).unwrap();

        for key in ["balances", "transfers", "totalSpentCents", "warnings"] {
            assert!(json.get(key).is_some(), "falta la clave {key} en GroupReport");
        }
        let balance = &json["balances"][0];
        for key in ["personId", "paidCents", "owedCents", "settledCents", "netCents"] {
            assert!(balance.get(key).is_some(), "falta la clave {key} en PersonBalance");
        }
        let transfer = &json["transfers"][0];
        for key in ["fromPersonId", "toPersonId", "amountCents"] {
            assert!(transfer.get(key).is_some(), "falta la clave {key} en Transfer");
        }
    }

    #[test]
    fn column_mapping_from_the_frontend_deserializes() {
        // Tal cual lo manda el asistente de importación, con nulos incluidos.
        let json = r#"{
          "date": 0, "description": 1, "amount": 2,
          "debit": null, "credit": null, "balance": 3,
          "dateFormat": null, "decimal": "comma",
          "skipRows": 1, "hasHeader": true, "invertSign": false,
          "delimiter": ";", "encoding": "utf-8"
        }"#;
        let mapping: ColumnMapping = serde_json::from_str(json).expect("ColumnMapping no encaja");
        assert_eq!(mapping.date, Some(0));
        assert_eq!(mapping.balance, Some(3));
        assert_eq!(mapping.skip_rows, 1);
        assert!(mapping.has_header);
        assert_eq!(mapping.delimiter.as_deref(), Some(";"));
    }

    #[test]
    fn import_result_serializes_with_the_keys_the_frontend_reads() {
        let csv = b"Fecha;Concepto;Importe;Saldo\n03/04/2026;COMPRA;-45,60;1.234,40\n";
        let sniffed = sniff_bank_file(csv.to_vec(), None);
        let json = serde_json::to_value(&sniffed).unwrap();
        for key in ["encoding", "delimiter", "preview", "headerRow", "totalRows", "suggested"] {
            assert!(json.get(key).is_some(), "falta la clave {key} en CsvSniff");
        }

        let result = import_bank_file(csv.to_vec(), sniffed.suggested);
        let json = serde_json::to_value(&result).unwrap();
        for key in ["transactions", "errors", "skipped"] {
            assert!(json.get(key).is_some(), "falta la clave {key} en ImportResult");
        }
        let tx = &json["transactions"][0];
        for key in ["row", "date", "description", "amountCents", "balanceCents", "dedupKey"] {
            assert!(tx.get(key).is_some(), "falta la clave {key} en ImportedTx");
        }
        assert_eq!(tx["amountCents"], -4560);
        assert_eq!(tx["date"], "2026-04-03");
    }

    #[test]
    fn transactions_and_query_from_the_frontend_deserialize() {
        let json = r#"[
          {
            "id": "t1", "date": "2026-01-10", "amountCents": -4560,
            "categoryId": "super", "accountId": "main",
            "description": "COMPRA MERCADONA", "excluded": false
          },
          {
            "id": "t2", "date": "2026-01-25", "amountCents": 180000,
            "categoryId": null, "accountId": "main",
            "description": "NOMINA", "excluded": false
          }
        ]"#;
        let transactions: Vec<TxInput> = serde_json::from_str(json).expect("TxInput no encaja");

        // `api.ts` manda la consulta con nulos donde no hay filtro.
        let query: ReportQuery = serde_json::from_str(
            r#"{ "from": "2026-01-01", "to": "2026-01-31", "accountIds": null, "categoryIds": null, "topExpenses": 5 }"#,
        )
        .expect("ReportQuery no encaja");

        let report = summarize_transactions(transactions, query);
        assert_eq!(report.income_cents, 180_000);
        assert_eq!(report.expense_cents, 4_560);

        let json = serde_json::to_value(&report).unwrap();
        for key in [
            "months", "byCategory", "incomeCents", "expenseCents", "netCents",
            "avgMonthlyExpenseCents", "topExpenses", "transactionCount", "excludedCount",
        ] {
            assert!(json.get(key).is_some(), "falta la clave {key} en PeriodReport");
        }
        assert!(json["months"][0].get("month").is_some());
        assert!(json["byCategory"][0].get("shareBp").is_some());
    }

    #[test]
    fn empty_query_object_is_accepted() {
        // El resumen llama sin filtros: `{}` tiene que valer.
        let query: ReportQuery = serde_json::from_str("{}").expect("ReportQuery vacía no encaja");
        let report = summarize_transactions(Vec::new(), query);
        assert_eq!(report.transaction_count, 0);
    }

    #[test]
    fn budget_payload_from_the_frontend_deserializes() {
        let budgets: Vec<Budget> =
            serde_json::from_str(r#"[{ "categoryId": "super", "limitCents": 30000 }]"#)
                .expect("Budget no encaja");
        let transactions: Vec<TxInput> = serde_json::from_str(
            r#"[{ "id": "t1", "date": "2026-01-10", "amountCents": -35000,
                  "categoryId": "super", "accountId": "main", "description": "", "excluded": false }]"#,
        )
        .unwrap();

        let status = budget_status(transactions, budgets, "2026-01".to_string());
        assert_eq!(status.len(), 1);
        assert!(status[0].over_budget);

        let json = serde_json::to_value(&status[0]).unwrap();
        for key in ["categoryId", "limitCents", "spentCents", "remainingCents", "usedBp", "overBudget"] {
            assert!(json.get(key).is_some(), "falta la clave {key} en BudgetStatus");
        }
    }
}
