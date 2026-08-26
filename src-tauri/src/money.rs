//! Dinero como enteros de céntimos.
//!
//! Nunca usamos `f64` para importes: 0.1 + 0.2 != 0.3 y en una app de deudas
//! un céntimo perdido por redondeo se acumula y descuadra los saldos.

/// Importe en céntimos. Positivo = entra, negativo = sale.
pub type Cents = i64;

/// Error al interpretar un importe escrito por un humano o exportado por un banco.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum MoneyError {
    Empty,
    Invalid(String),
}

impl std::fmt::Display for MoneyError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            MoneyError::Empty => write!(f, "importe vacío"),
            MoneyError::Invalid(s) => write!(f, "importe no reconocido: {s:?}"),
        }
    }
}

impl std::error::Error for MoneyError {}

/// Cómo viene formateado el número en un fichero concreto.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DecimalStyle {
    /// `1.234,56` — lo habitual en exportaciones de bancos españoles.
    Comma,
    /// `1,234.56` — formato anglosajón.
    Dot,
    /// Deducirlo de cada valor. Útil cuando el fichero mezcla o no sabemos.
    Auto,
}

impl Default for DecimalStyle {
    fn default() -> Self {
        DecimalStyle::Auto
    }
}

/// Interpreta un importe tal y como aparece en un CSV bancario.
///
/// Tolera lo que se ve en la práctica: símbolo de moneda, espacios finos como
/// separador de millares, signo detrás del número, negativos entre paréntesis
/// y sufijos tipo `EUR`.
pub fn parse_amount(raw: &str, style: DecimalStyle) -> Result<Cents, MoneyError> {
    let mut s = raw.trim().to_string();
    if s.is_empty() {
        return Err(MoneyError::Empty);
    }

    // Negativos contables: (1.234,56) == -1.234,56
    let mut negative = false;
    if s.starts_with('(') && s.ends_with(')') {
        negative = true;
        s = s[1..s.len() - 1].trim().to_string();
    }

    // Fuera moneda y separadores de millares "invisibles".
    for junk in ['€', '$', '£', '\u{00a0}', '\u{202f}', '\u{2007}', ' ', '\''] {
        s = s.replace(junk, "");
    }
    for suffix in ["EUR", "eur", "Eur", "USD", "usd"] {
        if let Some(stripped) = s.strip_suffix(suffix) {
            s = stripped.trim().to_string();
        }
    }

    // Signo, delante o detrás.
    if let Some(rest) = s.strip_suffix('-') {
        negative = !negative;
        s = rest.trim().to_string();
    } else if let Some(rest) = s.strip_suffix('+') {
        s = rest.trim().to_string();
    }
    if let Some(rest) = s.strip_prefix('-') {
        negative = !negative;
        s = rest.trim().to_string();
    } else if let Some(rest) = s.strip_prefix('+') {
        s = rest.trim().to_string();
    }

    if s.is_empty() {
        return Err(MoneyError::Invalid(raw.to_string()));
    }

    let normalized = normalize_separators(&s, style).ok_or_else(|| MoneyError::Invalid(raw.to_string()))?;

    let (int_part, frac_part) = match normalized.split_once('.') {
        Some((i, f)) => (i, f),
        None => (normalized.as_str(), ""),
    };

    if int_part.chars().any(|c| !c.is_ascii_digit()) || frac_part.chars().any(|c| !c.is_ascii_digit()) {
        return Err(MoneyError::Invalid(raw.to_string()));
    }

    let units: i64 = if int_part.is_empty() {
        0
    } else {
        int_part.parse().map_err(|_| MoneyError::Invalid(raw.to_string()))?
    };

    // Redondeo al céntimo mirando el tercer decimal, para ficheros con 3+ decimales.
    let cents: i64 = match frac_part.len() {
        0 => 0,
        1 => frac_part.parse::<i64>().map_err(|_| MoneyError::Invalid(raw.to_string()))? * 10,
        _ => {
            let two: i64 = frac_part[..2].parse().map_err(|_| MoneyError::Invalid(raw.to_string()))?;
            let next = frac_part.as_bytes().get(2).map(|b| b - b'0').unwrap_or(0);
            two + if next >= 5 { 1 } else { 0 }
        }
    };

    let total = units
        .checked_mul(100)
        .and_then(|v| v.checked_add(cents))
        .ok_or_else(|| MoneyError::Invalid(raw.to_string()))?;

    Ok(if negative { -total } else { total })
}

/// Deja el número con `.` como separador decimal y sin millares.
fn normalize_separators(s: &str, style: DecimalStyle) -> Option<String> {
    let last_comma = s.rfind(',');
    let last_dot = s.rfind('.');

    let decimal_sep = match style {
        DecimalStyle::Comma => Some(','),
        DecimalStyle::Dot => Some('.'),
        DecimalStyle::Auto => match (last_comma, last_dot) {
            // Con ambos presentes, el último es el decimal: "1.234,56" vs "1,234.56".
            (Some(c), Some(d)) => Some(if c > d { ',' } else { '.' }),
            // Solo uno: es decimal si deja 1-2 dígitos detrás, si no es millares.
            (Some(c), None) => {
                if s.len() - c - 1 <= 2 {
                    Some(',')
                } else {
                    None
                }
            }
            (None, Some(d)) => {
                if s.len() - d - 1 <= 2 {
                    Some('.')
                } else {
                    None
                }
            }
            (None, None) => None,
        },
    };

    let mut out = String::with_capacity(s.len());
    match decimal_sep {
        Some(sep) => {
            // Solo la ÚLTIMA aparición del separador decimal cuenta; el resto son millares.
            let pos = s.rfind(sep)?;
            for (i, c) in s.char_indices() {
                if i == pos {
                    out.push('.');
                } else if c != ',' && c != '.' {
                    out.push(c);
                }
            }
        }
        None => {
            for c in s.chars() {
                if c != ',' && c != '.' {
                    out.push(c);
                }
            }
        }
    }
    Some(out)
}

/// Reparte `total` entre `weights` sin perder ni inventar céntimos.
///
/// Método del mayor resto: reparte la parte entera y luego asigna los céntimos
/// sobrantes a quien tenga el resto más grande. La suma del resultado es
/// exactamente `total`, que es lo que impide que un grupo quede descuadrado.
pub fn split_by_weights(total: Cents, weights: &[i64]) -> Vec<Cents> {
    let n = weights.len();
    if n == 0 {
        return Vec::new();
    }
    let sum: i64 = weights.iter().sum();
    if sum <= 0 {
        // Sin pesos válidos, reparto a partes iguales.
        return split_equally(total, n);
    }

    let sign = if total < 0 { -1 } else { 1 };
    let abs = total.abs();

    let mut shares = Vec::with_capacity(n);
    let mut remainders = Vec::with_capacity(n);
    let mut assigned: i64 = 0;

    for (i, &w) in weights.iter().enumerate() {
        let w = w.max(0);
        let exact = abs.saturating_mul(w);
        let base = exact / sum;
        shares.push(base);
        remainders.push((exact % sum, i));
        assigned += base;
    }

    let mut leftover = abs - assigned;
    // Mayor resto primero; a igualdad, el índice más bajo, para que sea determinista.
    remainders.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
    let mut k = 0;
    while leftover > 0 && !remainders.is_empty() {
        shares[remainders[k % n].1] += 1;
        leftover -= 1;
        k += 1;
    }

    shares.into_iter().map(|c| c * sign).collect()
}

/// Reparte `total` a partes iguales entre `n`, colocando los céntimos sobrantes
/// en los primeros participantes.
pub fn split_equally(total: Cents, n: usize) -> Vec<Cents> {
    if n == 0 {
        return Vec::new();
    }
    let sign = if total < 0 { -1 } else { 1 };
    let abs = total.abs();
    let n64 = n as i64;
    let base = abs / n64;
    let extra = abs % n64;
    (0..n)
        .map(|i| (base + if (i as i64) < extra { 1 } else { 0 }) * sign)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_spanish_bank_amounts() {
        assert_eq!(parse_amount("1.234,56", DecimalStyle::Auto), Ok(123456));
        assert_eq!(parse_amount("-1.234,56", DecimalStyle::Auto), Ok(-123456));
        assert_eq!(parse_amount("1.234,56-", DecimalStyle::Auto), Ok(-123456));
        assert_eq!(parse_amount("(1.234,56)", DecimalStyle::Auto), Ok(-123456));
        assert_eq!(parse_amount("12,50 EUR", DecimalStyle::Auto), Ok(1250));
        assert_eq!(parse_amount("-45,00 €", DecimalStyle::Auto), Ok(-4500));
    }

    #[test]
    fn parses_anglo_amounts() {
        assert_eq!(parse_amount("1,234.56", DecimalStyle::Auto), Ok(123456));
        assert_eq!(parse_amount("1234.5", DecimalStyle::Auto), Ok(123450));
        assert_eq!(parse_amount("0.07", DecimalStyle::Auto), Ok(7));
    }

    #[test]
    fn thousands_only_is_not_a_decimal() {
        // Tres dígitos detrás del separador => millares, no decimales.
        assert_eq!(parse_amount("1.234", DecimalStyle::Auto), Ok(123400));
        assert_eq!(parse_amount("1,234", DecimalStyle::Auto), Ok(123400));
        // Con estilo explícito manda el perfil del banco: si la coma es el
        // decimal, "1,234" son 1,234 € y se redondean a 1,23 €.
        assert_eq!(parse_amount("1,234", DecimalStyle::Comma), Ok(123));
    }

    #[test]
    fn rounds_third_decimal() {
        assert_eq!(parse_amount("1,005", DecimalStyle::Comma), Ok(101));
        assert_eq!(parse_amount("1,004", DecimalStyle::Comma), Ok(100));
    }

    #[test]
    fn rejects_garbage() {
        assert!(parse_amount("", DecimalStyle::Auto).is_err());
        assert!(parse_amount("Concepto", DecimalStyle::Auto).is_err());
        assert!(parse_amount("12a,50", DecimalStyle::Auto).is_err());
    }

    #[test]
    fn equal_split_never_loses_cents() {
        let parts = split_equally(1000, 3);
        assert_eq!(parts, vec![334, 333, 333]);
        assert_eq!(parts.iter().sum::<i64>(), 1000);
    }

    #[test]
    fn weighted_split_never_loses_cents() {
        let parts = split_by_weights(1000, &[1, 1, 1]);
        assert_eq!(parts.iter().sum::<i64>(), 1000);

        let parts = split_by_weights(10_00, &[2, 1]);
        assert_eq!(parts, vec![667, 333]);
        assert_eq!(parts.iter().sum::<i64>(), 1000);

        // Un caso feo: 0,01 € entre 3.
        let parts = split_by_weights(1, &[1, 1, 1]);
        assert_eq!(parts.iter().sum::<i64>(), 1);
    }

    #[test]
    fn negative_totals_keep_sign_and_sum() {
        let parts = split_equally(-1000, 3);
        assert_eq!(parts.iter().sum::<i64>(), -1000);
        let parts = split_by_weights(-1000, &[3, 1]);
        assert_eq!(parts.iter().sum::<i64>(), -1000);
    }
}
