//! Importación de movimientos desde ficheros exportados por el banco.
//!
//! No hay un formato estándar: cada banco elige delimitador, codificación,
//! orden de columnas y cuántas líneas de cabecera decorativa mete antes de los
//! datos. En vez de mantener un parser por banco, aquí se hace lo siguiente:
//!
//! 1. `sniff` inspecciona el fichero y **propone** un mapeo de columnas.
//! 2. El usuario lo confirma o lo corrige en la UI.
//! 3. `parse` aplica ese mapeo y devuelve los movimientos, fila a fila,
//!    reportando los errores en vez de abortar el fichero entero.
//!
//! El perfil resultante se puede guardar por banco para no repetir el paso 2.

use chrono::NaiveDate;
use serde::{Deserialize, Serialize};

use crate::money::{parse_amount, Cents, DecimalStyle};

/// Cuántas filas se devuelven como muestra al inspeccionar el fichero.
const PREVIEW_ROWS: usize = 25;

/// Formatos de fecha que se prueban cuando no se fija uno.
///
/// El orden importa: día primero, porque el objetivo son bancos españoles y
/// `03/04/2026` es el 3 de abril, no el 4 de marzo.
const DATE_FORMATS: &[&str] = &[
    "%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y", "%Y-%m-%d", "%Y/%m/%d", "%d/%m/%y", "%d-%m-%y", "%d.%m.%y",
    "%Y%m%d",
];

/// Delimitadores candidatos, del más probable al menos.
const DELIMITERS: &[u8] = &[b';', b',', b'\t', b'|'];

/// Qué columna es qué, y cómo interpretar su contenido.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ColumnMapping {
    /// Índice de la columna de fecha.
    pub date: Option<usize>,
    /// Índice de la columna de concepto.
    pub description: Option<usize>,
    /// Columna de importe con signo. Alternativa a `debit`/`credit`.
    pub amount: Option<usize>,
    /// Columna de cargos (se fuerza a negativo).
    pub debit: Option<usize>,
    /// Columna de abonos (se fuerza a positivo).
    pub credit: Option<usize>,
    /// Columna de saldo tras el movimiento, si el banco la da.
    pub balance: Option<usize>,
    /// Formato `chrono` explícito. `None` prueba `DATE_FORMATS`.
    #[serde(default)]
    pub date_format: Option<String>,
    #[serde(default)]
    pub decimal: DecimalStyle,
    /// Filas a saltar antes de la cabecera (preámbulo del banco).
    #[serde(default)]
    pub skip_rows: usize,
    #[serde(default)]
    pub has_header: bool,
    /// Para bancos que exportan los gastos en positivo.
    #[serde(default)]
    pub invert_sign: bool,
    /// Delimitador, como cadena de un carácter.
    #[serde(default)]
    pub delimiter: Option<String>,
    /// `"utf-8"`, `"windows-1252"` o `None` para autodetectar.
    #[serde(default)]
    pub encoding: Option<String>,
}

impl Default for ColumnMapping {
    fn default() -> Self {
        Self {
            date: None,
            description: None,
            amount: None,
            debit: None,
            credit: None,
            balance: None,
            date_format: None,
            decimal: DecimalStyle::Auto,
            skip_rows: 0,
            has_header: true,
            invert_sign: false,
            delimiter: None,
            encoding: None,
        }
    }
}

/// Lo que se ha deducido del fichero, para que la UI lo muestre y lo confirme.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CsvSniff {
    pub encoding: String,
    pub delimiter: String,
    /// Filas tal cual, incluyendo el preámbulo, hasta `PREVIEW_ROWS`.
    pub preview: Vec<Vec<String>>,
    /// Índice, dentro de `preview`, de la fila que parece la cabecera.
    pub header_row: usize,
    pub total_rows: usize,
    /// Mapeo propuesto. La UI lo puede editar antes de importar.
    pub suggested: ColumnMapping,
}

/// Un movimiento ya interpretado.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedTx {
    /// Fila original en el fichero, para poder señalarla en la UI.
    pub row: usize,
    /// Fecha en ISO `YYYY-MM-DD`.
    pub date: String,
    pub description: String,
    /// Negativo = gasto, positivo = ingreso.
    pub amount_cents: Cents,
    pub balance_cents: Option<Cents>,
    /// Clave estable para detectar reimportaciones del mismo movimiento.
    pub dedup_key: String,
}

/// Una fila que no se ha podido interpretar.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RowError {
    pub row: usize,
    pub message: String,
    pub raw: String,
}

/// Resultado de importar un fichero.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub transactions: Vec<ImportedTx>,
    /// Filas rechazadas. El resto del fichero se importa igual.
    pub errors: Vec<RowError>,
    /// Filas vacías o de cabecera que se han ignorado sin ser un error.
    pub skipped: usize,
}

/// Pasa los bytes del fichero a texto, detectando la codificación.
///
/// Los bancos españoles exportan a menudo en Windows-1252, y leer eso como
/// UTF-8 deja los conceptos llenos de caracteres roídos.
fn decode(bytes: &[u8], forced: Option<&str>) -> (String, String) {
    match forced.map(|s| s.to_ascii_lowercase()).as_deref() {
        Some("utf-8") | Some("utf8") => {
            return (String::from_utf8_lossy(bytes).into_owned(), "utf-8".into())
        }
        Some("windows-1252") | Some("cp1252") | Some("latin1") | Some("iso-8859-1") => {
            let (text, _, _) = encoding_rs::WINDOWS_1252.decode(bytes);
            return (text.into_owned(), "windows-1252".into());
        }
        _ => {}
    }

    // BOM de UTF-8: lo quitamos, si no la primera cabecera queda con basura delante.
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        return (
            String::from_utf8_lossy(&bytes[3..]).into_owned(),
            "utf-8".into(),
        );
    }

    match std::str::from_utf8(bytes) {
        Ok(s) => (s.to_string(), "utf-8".into()),
        Err(_) => {
            let (text, _, _) = encoding_rs::WINDOWS_1252.decode(bytes);
            (text.into_owned(), "windows-1252".into())
        }
    }
}

/// Elige el delimitador que parte el fichero en más columnas de forma constante.
///
/// Contar apariciones no basta: un concepto como "PAGO, S.L." mete comas
/// sueltas. Lo que se busca es el delimitador cuyo número de columnas se repite
/// igual en más líneas.
fn sniff_delimiter(text: &str) -> u8 {
    let sample: Vec<&str> = text.lines().filter(|l| !l.trim().is_empty()).take(40).collect();
    if sample.is_empty() {
        return b';';
    }

    let mut best = (b';', 0usize, 0usize); // (delim, líneas consistentes, columnas)

    for &delim in DELIMITERS {
        let mut counts: std::collections::HashMap<usize, usize> = std::collections::HashMap::new();
        for line in &sample {
            let cols = split_naive(line, delim).len();
            if cols > 1 {
                *counts.entry(cols).or_insert(0) += 1;
            }
        }
        if let Some((&cols, &lines)) = counts.iter().max_by_key(|(cols, lines)| (**lines, **cols)) {
            if (lines, cols) > (best.1, best.2) {
                best = (delim, lines, cols);
            }
        }
    }

    best.0
}

/// Partido rápido respetando comillas, solo para puntuar delimitadores.
fn split_naive(line: &str, delim: u8) -> Vec<&str> {
    let mut out = Vec::new();
    let mut in_quotes = false;
    let mut start = 0;
    let bytes = line.as_bytes();
    for i in 0..bytes.len() {
        match bytes[i] {
            b'"' => in_quotes = !in_quotes,
            b if b == delim && !in_quotes => {
                out.push(&line[start..i]);
                start = i + 1;
            }
            _ => {}
        }
    }
    out.push(&line[start..]);
    out
}

/// Lee el texto como CSV con el delimitador dado.
fn read_rows(text: &str, delim: u8) -> Vec<Vec<String>> {
    let mut reader = csv::ReaderBuilder::new()
        .delimiter(delim)
        .has_headers(false)
        // Los bancos meten filas con distinto número de campos (totales, notas).
        .flexible(true)
        .from_reader(text.as_bytes());

    reader
        .records()
        .filter_map(Result::ok)
        .map(|r| r.iter().map(|f| f.trim().to_string()).collect())
        .collect()
}

/// Busca la fila donde empiezan de verdad las columnas.
///
/// Los extractos suelen abrir con "Cuenta: ES...", líneas en blanco y un
/// título, y solo después la cabecera real.
fn find_header_row(rows: &[Vec<String>]) -> usize {
    if rows.is_empty() {
        return 0;
    }

    // 1. Lo más fiable: la fila con más nombres de columna reconocibles.
    //    Se exigen dos tipos distintos para que una coincidencia suelta en una
    //    fila de datos no se haga pasar por cabecera.
    let mut best = (0usize, 0usize); // (tipos reconocidos, índice)
    for (i, row) in rows.iter().take(30).enumerate() {
        let mut kinds: Vec<&str> = row.iter().filter_map(|c| header_kind(c)).collect();
        kinds.sort_unstable();
        kinds.dedup();
        if kinds.len() > best.0 {
            best = (kinds.len(), i);
        }
    }
    if best.0 >= 2 {
        return best.1;
    }

    // 2. Sin cabecera reconocible, la primera fila con el número de columnas
    //    dominante, que es lo que deja atrás el preámbulo decorativo.
    //
    //    Se cuentan campos totales y no campos con contenido: en los extractos
    //    con par cargo/abono cada fila de datos deja uno de los dos vacío, y
    //    contar solo los llenos haría pasar una fila de datos por cabecera.
    let mut counts: std::collections::HashMap<usize, usize> = std::collections::HashMap::new();
    for row in rows.iter().take(60) {
        if row.len() > 1 {
            *counts.entry(row.len()).or_insert(0) += 1;
        }
    }
    let dominant = counts
        .iter()
        .max_by_key(|(cols, lines)| (**lines, **cols))
        .map(|(cols, _)| *cols)
        .unwrap_or(0);

    rows.iter().position(|row| row.len() == dominant).unwrap_or(0)
}

/// ¿Este texto parece el nombre de una columna, y de cuál?
fn header_kind(name: &str) -> Option<&'static str> {
    let n = name
        .to_lowercase()
        .replace(['á', 'à'], "a")
        .replace(['é', 'è'], "e")
        .replace(['í', 'ì'], "i")
        .replace(['ó', 'ò'], "o")
        .replace(['ú', 'ù'], "u");
    let n = n.trim();

    // El orden importa: "fecha valor" no debe ganarle a "fecha operacion".
    const DATE: &[&str] = &["fecha operacion", "f. operacion", "fecha contable", "fecha", "f. valor", "fecha valor", "data", "date"];
    const DESC: &[&str] = &["concepto", "descripcion", "descripción", "movimiento", "detalle", "referencia", "description", "concepte"];
    const AMOUNT: &[&str] = &["importe", "amount", "cantidad", "import"];
    const DEBIT: &[&str] = &["debe", "cargo", "cargos", "debit", "salida"];
    const CREDIT: &[&str] = &["haber", "abono", "abonos", "credit", "entrada"];
    const BALANCE: &[&str] = &["saldo", "balance", "saldo disponible"];

    for (needles, kind) in [
        (DATE, "date"),
        (DESC, "description"),
        (BALANCE, "balance"),
        (DEBIT, "debit"),
        (CREDIT, "credit"),
        (AMOUNT, "amount"),
    ] {
        if needles.iter().any(|needle| n == *needle) {
            return Some(kind);
        }
    }
    // Segunda pasada, más laxa, por si la cabecera lleva coletillas.
    for (needles, kind) in [
        (DATE, "date"),
        (DESC, "description"),
        (BALANCE, "balance"),
        (DEBIT, "debit"),
        (CREDIT, "credit"),
        (AMOUNT, "amount"),
    ] {
        if needles.iter().any(|needle| n.contains(needle)) {
            return Some(kind);
        }
    }
    None
}

/// Prueba a leer una fecha con los formatos conocidos o con uno fijado.
fn parse_date(raw: &str, format: Option<&str>) -> Option<NaiveDate> {
    let raw = raw.trim();
    if raw.is_empty() {
        return None;
    }
    if let Some(fmt) = format {
        return NaiveDate::parse_from_str(raw, fmt).ok();
    }
    // Algunos bancos añaden la hora detrás de la fecha.
    let head = raw.split(&[' ', 'T'][..]).next().unwrap_or(raw);
    for fmt in DATE_FORMATS {
        if let Ok(d) = NaiveDate::parse_from_str(head, fmt) {
            return Some(d);
        }
    }
    None
}

/// Cuando no hay cabecera reconocible, deduce las columnas por su contenido.
fn guess_by_content(rows: &[Vec<String>], mapping: &mut ColumnMapping) {
    let cols = rows.iter().map(|r| r.len()).max().unwrap_or(0);
    let mut date_hits = vec![0usize; cols];
    let mut amount_hits = vec![0usize; cols];
    let mut text_len = vec![0usize; cols];

    for row in rows.iter().take(40) {
        for (i, cell) in row.iter().enumerate() {
            if i >= cols || cell.is_empty() {
                continue;
            }
            if parse_date(cell, mapping.date_format.as_deref()).is_some() {
                date_hits[i] += 1;
            }
            if parse_amount(cell, mapping.decimal).is_ok() {
                amount_hits[i] += 1;
            }
            text_len[i] += cell.len();
        }
    }

    if mapping.date.is_none() {
        mapping.date = argmax(&date_hits);
    }
    if mapping.amount.is_none() && mapping.debit.is_none() && mapping.credit.is_none() {
        // De las columnas numéricas, el importe suele ser la primera y el saldo
        // la última; el saldo casi nunca es negativo.
        let numeric: Vec<usize> = (0..cols)
            .filter(|&i| amount_hits[i] > 0 && Some(i) != mapping.date)
            .collect();
        mapping.amount = numeric.first().copied();
        if numeric.len() > 1 && mapping.balance.is_none() {
            mapping.balance = numeric.last().copied();
        }
    }
    if mapping.description.is_none() {
        // La columna con más texto que no sea fecha ni importe.
        let candidates: Vec<usize> = (0..cols)
            .filter(|&i| Some(i) != mapping.date && Some(i) != mapping.amount && Some(i) != mapping.balance)
            .collect();
        mapping.description = candidates
            .into_iter()
            .max_by_key(|&i| text_len[i])
            .filter(|&i| text_len[i] > 0);
    }
}

fn argmax(v: &[usize]) -> Option<usize> {
    v.iter()
        .enumerate()
        .filter(|(_, &n)| n > 0)
        .max_by_key(|(_, &n)| n)
        .map(|(i, _)| i)
}

/// Inspecciona el fichero y propone cómo leerlo.
pub fn sniff(bytes: &[u8], forced_encoding: Option<&str>) -> CsvSniff {
    let (text, encoding) = decode(bytes, forced_encoding);
    let delim = sniff_delimiter(&text);
    let rows = read_rows(&text, delim);
    let header_row = find_header_row(&rows);

    let mut mapping = ColumnMapping {
        skip_rows: header_row,
        delimiter: Some((delim as char).to_string()),
        encoding: Some(encoding.clone()),
        ..Default::default()
    };

    // Primero por nombre de cabecera, que es mucho más fiable.
    let mut recognised = 0;
    if let Some(header) = rows.get(header_row) {
        for (i, cell) in header.iter().enumerate() {
            match header_kind(cell) {
                Some("date") if mapping.date.is_none() => {
                    mapping.date = Some(i);
                    recognised += 1;
                }
                Some("description") if mapping.description.is_none() => {
                    mapping.description = Some(i);
                    recognised += 1;
                }
                Some("amount") if mapping.amount.is_none() => {
                    mapping.amount = Some(i);
                    recognised += 1;
                }
                Some("debit") if mapping.debit.is_none() => {
                    mapping.debit = Some(i);
                    recognised += 1;
                }
                Some("credit") if mapping.credit.is_none() => {
                    mapping.credit = Some(i);
                    recognised += 1;
                }
                Some("balance") if mapping.balance.is_none() => {
                    mapping.balance = Some(i);
                    recognised += 1;
                }
                _ => {}
            }
        }
    }
    mapping.has_header = recognised >= 2;

    // Si la cabecera no ha dicho gran cosa, mirar los datos.
    let data_rows: Vec<Vec<String>> = rows
        .iter()
        .skip(header_row + if mapping.has_header { 1 } else { 0 })
        .cloned()
        .collect();
    if recognised < 2 {
        guess_by_content(&data_rows, &mut mapping);
    }

    // Deducir el estilo decimal de la propia columna de importes.
    mapping.decimal = guess_decimal_style(&data_rows, &mapping);

    CsvSniff {
        encoding,
        delimiter: (delim as char).to_string(),
        preview: rows.iter().take(PREVIEW_ROWS).cloned().collect(),
        header_row,
        total_rows: rows.len(),
        suggested: mapping,
    }
}

/// Mira los importes reales para decidir si el decimal es coma o punto.
fn guess_decimal_style(rows: &[Vec<String>], mapping: &ColumnMapping) -> DecimalStyle {
    let col = mapping.amount.or(mapping.debit).or(mapping.credit);
    let Some(col) = col else {
        return DecimalStyle::Auto;
    };

    let mut comma = 0;
    let mut dot = 0;
    for row in rows.iter().take(60) {
        let Some(cell) = row.get(col) else { continue };
        let last_comma = cell.rfind(',');
        let last_dot = cell.rfind('.');
        match (last_comma, last_dot) {
            (Some(c), Some(d)) => {
                if c > d {
                    comma += 1
                } else {
                    dot += 1
                }
            }
            // Un único separador con 2 decimales detrás es la pista más clara.
            (Some(c), None) if cell.len() - c - 1 == 2 => comma += 1,
            (None, Some(d)) if cell.len() - d - 1 == 2 => dot += 1,
            _ => {}
        }
    }

    if comma > dot {
        DecimalStyle::Comma
    } else if dot > comma {
        DecimalStyle::Dot
    } else {
        DecimalStyle::Auto
    }
}

/// Normaliza el concepto para comparar movimientos entre importaciones.
fn normalize_description(s: &str) -> String {
    s.to_lowercase().split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Aplica un mapeo y devuelve los movimientos.
///
/// Una fila mala no aborta el fichero: se anota en `errors` y se sigue.
pub fn parse(bytes: &[u8], mapping: &ColumnMapping) -> ImportResult {
    let (text, _) = decode(bytes, mapping.encoding.as_deref());
    let delim = mapping
        .delimiter
        .as_deref()
        .and_then(|d| d.as_bytes().first().copied())
        .unwrap_or_else(|| sniff_delimiter(&text));

    let rows = read_rows(&text, delim);

    let data_start = mapping.skip_rows + if mapping.has_header { 1 } else { 0 };

    let mut transactions = Vec::new();
    let mut errors = Vec::new();
    let mut skipped = 0;

    // Un mismo movimiento puede repetirse legítimamente en el mismo día
    // (dos cafés de 1,50 €). El contador desempata para que las claves no choquen.
    let mut seen: std::collections::HashMap<String, usize> = std::collections::HashMap::new();

    for (idx, row) in rows.iter().enumerate() {
        if idx < data_start {
            continue;
        }
        if row.iter().all(|c| c.is_empty()) {
            skipped += 1;
            continue;
        }

        let raw = row.join(&(delim as char).to_string());

        let cell = |i: Option<usize>| -> &str { i.and_then(|i| row.get(i)).map(|s| s.as_str()).unwrap_or("") };

        // Fecha.
        let date_raw = cell(mapping.date);
        let Some(date) = parse_date(date_raw, mapping.date_format.as_deref()) else {
            if date_raw.is_empty() {
                // Sin fecha y sin nada más: casi siempre una fila de totales.
                skipped += 1;
            } else {
                errors.push(RowError {
                    row: idx,
                    message: format!("Fecha no reconocida: {date_raw:?}"),
                    raw,
                });
            }
            continue;
        };

        // Importe: o una columna con signo, o un par cargo/abono.
        let amount = if let Some(col) = mapping.amount {
            match parse_amount(cell(Some(col)), mapping.decimal) {
                Ok(v) => v,
                Err(e) => {
                    errors.push(RowError {
                        row: idx,
                        message: format!("Importe ilegible: {e}"),
                        raw,
                    });
                    continue;
                }
            }
        } else {
            let debit = parse_amount(cell(mapping.debit), mapping.decimal).unwrap_or(0);
            let credit = parse_amount(cell(mapping.credit), mapping.decimal).unwrap_or(0);
            if debit == 0 && credit == 0 {
                errors.push(RowError {
                    row: idx,
                    message: "Ni cargo ni abono con importe".to_string(),
                    raw,
                });
                continue;
            }
            // Cargo siempre sale, abono siempre entra, pase lo que ponga el signo.
            credit.abs() - debit.abs()
        };

        let amount = if mapping.invert_sign { -amount } else { amount };

        let balance = mapping
            .balance
            .map(|c| parse_amount(cell(Some(c)), mapping.decimal))
            .and_then(Result::ok);

        let description = cell(mapping.description).to_string();
        let date_iso = date.format("%Y-%m-%d").to_string();

        let base_key = format!("{date_iso}|{amount}|{}", normalize_description(&description));
        let n = seen.entry(base_key.clone()).or_insert(0);
        let dedup_key = if *n == 0 {
            base_key.clone()
        } else {
            format!("{base_key}#{n}")
        };
        *n += 1;

        transactions.push(ImportedTx {
            row: idx,
            date: date_iso,
            description,
            amount_cents: amount,
            balance_cents: balance,
            dedup_key,
        });
    }

    ImportResult {
        transactions,
        errors,
        skipped,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const BBVA_LIKE: &str = "Cuenta: ES12 3456 7890\n\
\n\
Fecha;Concepto;Importe;Saldo\n\
03/04/2026;COMPRA MERCADONA;-45,60;1.234,40\n\
04/04/2026;NOMINA ABRIL;1.800,00;3.034,40\n\
05/04/2026;RECIBO LUZ;-72,15;2.962,25\n";

    #[test]
    fn sniffs_semicolon_header_and_columns() {
        let s = sniff(BBVA_LIKE.as_bytes(), None);
        assert_eq!(s.delimiter, ";");
        assert_eq!(s.encoding, "utf-8");
        // El lector de CSV descarta la línea en blanco, así que la cabecera
        // queda en el índice 1. `preview` viene de las mismas filas, de modo
        // que el índice sigue siendo válido para pintarlo en la UI.
        assert_eq!(s.header_row, 1);
        let m = &s.suggested;
        assert!(m.has_header);
        assert_eq!(m.date, Some(0));
        assert_eq!(m.description, Some(1));
        assert_eq!(m.amount, Some(2));
        assert_eq!(m.balance, Some(3));
        assert_eq!(m.decimal, DecimalStyle::Comma);
    }

    #[test]
    fn parses_with_sniffed_mapping() {
        let s = sniff(BBVA_LIKE.as_bytes(), None);
        let r = parse(BBVA_LIKE.as_bytes(), &s.suggested);
        assert!(r.errors.is_empty(), "errores: {:?}", r.errors);
        assert_eq!(r.transactions.len(), 3);

        assert_eq!(r.transactions[0].date, "2026-04-03");
        assert_eq!(r.transactions[0].description, "COMPRA MERCADONA");
        assert_eq!(r.transactions[0].amount_cents, -4560);
        assert_eq!(r.transactions[0].balance_cents, Some(123440));

        assert_eq!(r.transactions[1].amount_cents, 180000);
    }

    #[test]
    fn handles_debit_credit_pair() {
        let csv = "Fecha,Concepto,Debe,Haber\n\
01/02/2026,ALQUILER,650.00,\n\
02/02/2026,TRANSFERENCIA,,120.50\n";
        let s = sniff(csv.as_bytes(), None);
        assert_eq!(s.suggested.debit, Some(2));
        assert_eq!(s.suggested.credit, Some(3));
        let r = parse(csv.as_bytes(), &s.suggested);
        assert!(r.errors.is_empty(), "errores: {:?}", r.errors);
        // El cargo se fuerza a negativo aunque venga en positivo.
        assert_eq!(r.transactions[0].amount_cents, -65000);
        assert_eq!(r.transactions[1].amount_cents, 12050);
    }

    #[test]
    fn decodes_windows_1252() {
        // "NÓMINA" en Windows-1252: la Ó es el byte 0xD3.
        let mut bytes = Vec::new();
        bytes.extend_from_slice("Fecha;Concepto;Importe\n01/03/2026;N".as_bytes());
        bytes.push(0xD3);
        bytes.extend_from_slice("MINA;1.500,00\n".as_bytes());

        let s = sniff(&bytes, None);
        assert_eq!(s.encoding, "windows-1252");
        let r = parse(&bytes, &s.suggested);
        assert_eq!(r.transactions[0].description, "NÓMINA");
        assert_eq!(r.transactions[0].amount_cents, 150000);
    }

    #[test]
    fn strips_utf8_bom_from_first_header() {
        let mut bytes = vec![0xEF, 0xBB, 0xBF];
        bytes.extend_from_slice("Fecha;Concepto;Importe\n01/03/2026;CAFE;-1,50\n".as_bytes());
        let s = sniff(&bytes, None);
        assert_eq!(s.suggested.date, Some(0), "el BOM ha roto la cabecera");
        let r = parse(&bytes, &s.suggested);
        assert_eq!(r.transactions.len(), 1);
    }

    #[test]
    fn commas_inside_quoted_description_do_not_break_columns() {
        let csv = "Fecha;Concepto;Importe\n\
01/03/2026;\"PAGO A GESTORIA, S.L.\";-121,00\n";
        let s = sniff(csv.as_bytes(), None);
        let r = parse(csv.as_bytes(), &s.suggested);
        assert!(r.errors.is_empty(), "errores: {:?}", r.errors);
        assert_eq!(r.transactions[0].description, "PAGO A GESTORIA, S.L.");
        assert_eq!(r.transactions[0].amount_cents, -12100);
    }

    #[test]
    fn bad_rows_are_reported_not_fatal() {
        let csv = "Fecha;Concepto;Importe\n\
01/03/2026;BIEN;-10,00\n\
no-es-fecha;MALA;-5,00\n\
02/03/2026;BIEN TAMBIEN;-7,50\n";
        let s = sniff(csv.as_bytes(), None);
        let r = parse(csv.as_bytes(), &s.suggested);
        assert_eq!(r.transactions.len(), 2);
        assert_eq!(r.errors.len(), 1);
        assert_eq!(r.errors[0].row, 2);
    }

    #[test]
    fn identical_movements_get_distinct_dedup_keys() {
        let csv = "Fecha;Concepto;Importe\n\
01/03/2026;CAFE;-1,50\n\
01/03/2026;CAFE;-1,50\n";
        let s = sniff(csv.as_bytes(), None);
        let r = parse(csv.as_bytes(), &s.suggested);
        assert_eq!(r.transactions.len(), 2);
        assert_ne!(r.transactions[0].dedup_key, r.transactions[1].dedup_key);
    }

    #[test]
    fn reimporting_the_same_file_produces_the_same_keys() {
        let s = sniff(BBVA_LIKE.as_bytes(), None);
        let a = parse(BBVA_LIKE.as_bytes(), &s.suggested);
        let b = parse(BBVA_LIKE.as_bytes(), &s.suggested);
        let ka: Vec<_> = a.transactions.iter().map(|t| &t.dedup_key).collect();
        let kb: Vec<_> = b.transactions.iter().map(|t| &t.dedup_key).collect();
        assert_eq!(ka, kb);
    }

    #[test]
    fn invert_sign_flips_expenses() {
        let csv = "Fecha;Concepto;Importe\n01/03/2026;COMPRA;45,60\n";
        let s = sniff(csv.as_bytes(), None);
        let mut m = s.suggested.clone();
        m.invert_sign = true;
        let r = parse(csv.as_bytes(), &m);
        assert_eq!(r.transactions[0].amount_cents, -4560);
    }

    #[test]
    fn tab_separated_without_header_is_guessed_from_content() {
        let csv = "01/03/2026\tCOMPRA SUPER\t-45,60\n02/03/2026\tGASOLINA\t-60,00\n";
        let s = sniff(csv.as_bytes(), None);
        assert_eq!(s.delimiter, "\t");
        assert!(!s.suggested.has_header);
        assert_eq!(s.suggested.date, Some(0));
        assert_eq!(s.suggested.description, Some(1));
        assert_eq!(s.suggested.amount, Some(2));
        let r = parse(csv.as_bytes(), &s.suggested);
        assert_eq!(r.transactions.len(), 2);
    }

    #[test]
    fn empty_file_is_not_a_crash() {
        let s = sniff(b"", None);
        assert_eq!(s.total_rows, 0);
        let r = parse(b"", &s.suggested);
        assert!(r.transactions.is_empty());
        assert!(r.errors.is_empty());
    }
}
