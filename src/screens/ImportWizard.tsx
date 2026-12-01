/**
 * Importación de un extracto del banco.
 *
 * Tres pasos: elegir fichero, confirmar qué columna es qué, importar. El paso
 * de confirmación existe porque no hay dos bancos que exporten igual: Rust
 * propone un mapeo mirando el fichero, pero la última palabra la tiene quien
 * está viendo sus propios movimientos.
 */
import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
  JAlert,
  JButton,
  JCard,
  JCollapsible,
  JInput,
  JSelect,
  JSwitch,
  toast,
} from "../ui/jelly";
import styles from "./ImportWizard.module.css";
import { EmptyState, Field, PageHeader, SectionTitle } from "../components/common";
import {
  importBankFile,
  sniffBankFile,
  type ColumnMapping,
  type CsvSniff,
  type ImportResult,
} from "../lib/api";
import { formatEurSigned } from "../lib/money";
import { formatDate } from "../lib/dates";
import {
  useAccounts,
  useCategories,
  useImportProfiles,
  useStore,
} from "../store/useStore";

type Step = "pick" | "map" | "done";

/** Opción "ninguna columna" en los desplegables de mapeo. */
const NONE = "__none__";

export function ImportWizard() {
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);

  const accounts = useAccounts();
  const categories = useCategories();
  const profiles = useImportProfiles();
  const importTransactions = useStore((state) => state.importTransactions);
  const saveImportProfile = useStore((state) => state.saveImportProfile);

  const [step, setStep] = useState<Step>("pick");
  const [busy, setBusy] = useState(false);
  const [fileName, setFileName] = useState("");
  /** Bytes del fichero: se guardan para reimportar al cambiar el mapeo. */
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [sniff, setSniff] = useState<CsvSniff | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [outcome, setOutcome] = useState<{ added: number; duplicates: number } | null>(null);

  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [categoryId, setCategoryId] = useState("");
  const [profileName, setProfileName] = useState("");

  const reset = () => {
    setStep("pick");
    setBytes(null);
    setSniff(null);
    setMapping(null);
    setResult(null);
    setOutcome(null);
    setFileName("");
    setProfileName("");
    if (fileInput.current) fileInput.current.value = "";
  };

  const onFile = async (file: File) => {
    setBusy(true);
    try {
      const data = new Uint8Array(await file.arrayBuffer());
      const detected = await sniffBankFile(data);

      setBytes(data);
      setFileName(file.name);
      setSniff(detected);

      // Si ya hay un perfil guardado para este banco se aplica tal cual: es el
      // sentido de guardarlo, no volver a confirmar columnas cada mes.
      const guessedName = file.name.replace(/\.[^.]+$/, "");
      const known = profiles.find((profile) =>
        guessedName.toLowerCase().includes(profile.name.toLowerCase()),
      );
      setMapping(known ? known.mapping : detected.suggested);
      setProfileName(known?.name ?? guessedName.slice(0, 24));

      setStep("map");
      if (known) toast(`Aplicado el perfil "${known.name}"`, "info");
    } catch (error) {
      console.error(error);
      toast("No se ha podido leer el fichero", "danger");
    } finally {
      setBusy(false);
    }
  };

  const runImport = async () => {
    if (!bytes || !mapping) return;
    if (!accountId) {
      toast("Elige la cuenta a la que van los movimientos", "warning");
      return;
    }
    setBusy(true);
    try {
      const parsed = await importBankFile(bytes, mapping);
      setResult(parsed);

      const added = importTransactions(
        accountId,
        parsed.transactions.map((transaction) => ({
          date: transaction.date,
          description: transaction.description,
          amountCents: transaction.amountCents,
          dedupKey: transaction.dedupKey,
        })),
        categoryId || null,
      );
      setOutcome(added);
      setStep("done");

      if (added.added === 0 && added.duplicates > 0) {
        toast("Todo estaba ya importado", "info");
      } else {
        toast(`${added.added} movimiento${added.added === 1 ? "" : "s"} importado${added.added === 1 ? "" : "s"}`, "success");
      }
    } catch (error) {
      console.error(error);
      toast("La importación ha fallado", "danger");
    } finally {
      setBusy(false);
    }
  };

  /** Recalcula la vista previa al tocar el mapeo. */
  const patchMapping = (patch: Partial<ColumnMapping>) => {
    setMapping((current) => (current ? { ...current, ...patch } : current));
  };

  return (
    <>
      <PageHeader
        title="Importar"
        subtitle="Trae los movimientos del banco sin teclearlos"
        action={
          <JButton variant="platinum" onClick={() => navigate("/cuentas")}>
            ← Cuentas
          </JButton>
        }
      />

      {step === "pick" && (
        <>
          <JCard>
            <EmptyState
              emoji="📥"
              title="Elige un fichero del banco"
              hint="Exporta tus movimientos desde la web o la app del banco en CSV (o TXT separado por tabuladores) y súbelo aquí. Se detectan solos el separador, la codificación y las columnas."
            />
          </JCard>

          <JButton block size="large" onClick={() => fileInput.current?.click()}>
            {busy ? "Leyendo..." : "Elegir fichero"}
          </JButton>

          <input
            ref={fileInput}
            type="file"
            className={styles.fileInput}
            accept=".csv,.txt,.tsv,text/csv,text/plain"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) void onFile(file);
            }}
          />

          {profiles.length > 0 && (
            <>
              <SectionTitle>Perfiles guardados</SectionTitle>
              <div className="list">
                {profiles.map((profile) => (
                  <div className="list__item list__item--static" key={profile.id}>
                    <span className="list__emoji" aria-hidden="true">
                      🏦
                    </span>
                    <span className="list__body">
                      <span className="list__title">{profile.name}</span>
                      <span className="list__meta">
                        Se aplicará solo si el nombre del fichero lo menciona
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {step === "map" && sniff && mapping && (
        <div className="stack--loose stack">
          <JAlert tone="info" size="small">
            <strong>{fileName}</strong> · {sniff.totalRows} filas · codificación {sniff.encoding} ·
            separador {sniff.delimiter === "\t" ? "tabulador" : `"${sniff.delimiter}"`}
          </JAlert>

          <div>
            <SectionTitle>Vista previa</SectionTitle>
            <PreviewTable sniff={sniff} mapping={mapping} />
          </div>

          <div>
            <SectionTitle>Qué es cada columna</SectionTitle>
            <div className="form">
              <ColumnSelect
                label="Fecha"
                sniff={sniff}
                value={mapping.date}
                onChange={(value) => patchMapping({ date: value })}
              />
              <ColumnSelect
                label="Concepto"
                sniff={sniff}
                value={mapping.description}
                onChange={(value) => patchMapping({ description: value })}
              />
              <ColumnSelect
                label="Importe (con signo)"
                sniff={sniff}
                value={mapping.amount}
                onChange={(value) =>
                  // Importe con signo y par cargo/abono son excluyentes: usar
                  // los dos a la vez contaría el movimiento dos veces.
                  patchMapping(
                    value === null
                      ? { amount: null }
                      : { amount: value, debit: null, credit: null },
                  )
                }
              />

              <JCollapsible header="El banco separa cargos y abonos en dos columnas">
                <div className={`form ${styles.collapsibleForm}`}>
                  <ColumnSelect
                    label="Cargos (lo que sale)"
                    sniff={sniff}
                    value={mapping.debit}
                    onChange={(value) => patchMapping({ debit: value, amount: null })}
                  />
                  <ColumnSelect
                    label="Abonos (lo que entra)"
                    sniff={sniff}
                    value={mapping.credit}
                    onChange={(value) => patchMapping({ credit: value, amount: null })}
                  />
                </div>
              </JCollapsible>

              <ColumnSelect
                label="Saldo (opcional)"
                sniff={sniff}
                value={mapping.balance}
                onChange={(value) => patchMapping({ balance: value })}
              />

              <JCollapsible header="Ajustes finos">
                <div className={`form ${styles.collapsibleForm}`}>
                  <Field label="Decimales">
                    <JSelect
                      value={mapping.decimal}
                      onValueChange={(value) =>
                        patchMapping({ decimal: value as ColumnMapping["decimal"] })
                      }
                      options={[
                        { value: "auto", label: "Detectar solo" },
                        { value: "comma", label: "Coma decimal (1.234,56)" },
                        { value: "dot", label: "Punto decimal (1,234.56)" },
                      ]}
                    />
                  </Field>

                  <Field label="Filas de cabecera a saltar">
                    <JInput
                      value={`${mapping.skipRows}`}
                      inputMode="numeric"
                      onValueChange={(value) => {
                        const parsed = Number.parseInt(value, 10);
                        patchMapping({ skipRows: Number.isFinite(parsed) ? Math.max(0, parsed) : 0 });
                      }}
                    />
                  </Field>

                  <JSwitch
                    checked={mapping.hasHeader}
                    onCheckedChange={(checked) => patchMapping({ hasHeader: checked })}
                  >
                    La primera fila útil son nombres de columna
                  </JSwitch>

                  <JSwitch
                    checked={mapping.invertSign}
                    onCheckedChange={(checked) => patchMapping({ invertSign: checked })}
                  >
                    Invertir el signo
                  </JSwitch>
                  <p className="small muted form__hint">
                    Para bancos que exportan los gastos en positivo.
                  </p>
                </div>
              </JCollapsible>
            </div>
          </div>

          <div>
            <SectionTitle>Dónde van</SectionTitle>
            <div className="form">
              <Field label="Cuenta">
                <JSelect
                  value={accountId}
                  onValueChange={setAccountId}
                  placeholder="Elige una cuenta"
                  options={accounts.map((account) => ({
                    value: account.id,
                    label: `${account.emoji} ${account.name}`,
                  }))}
                />
              </Field>

              <Field label="Categoría por defecto (opcional)">
                <JSelect
                  value={categoryId}
                  onValueChange={setCategoryId}
                  placeholder="Dejar sin categoría"
                  options={categories.map((category) => ({
                    value: category.id,
                    label: `${category.emoji} ${category.name}`,
                  }))}
                />
              </Field>

              <Field label="Guardar este mapeo como perfil">
                <JInput
                  value={profileName}
                  onValueChange={setProfileName}
                  placeholder="BBVA, Santander..."
                />
              </Field>
              <p className="small muted form__hint">
                Se reaplicará solo cuando el nombre del fichero contenga ese texto.
              </p>
            </div>
          </div>

          <div className="stack--tight stack">
            <JButton block size="large" onClick={() => void runImport()}>
              {busy ? "Importando..." : "Importar movimientos"}
            </JButton>
            <JButton
              block
              variant="platinum"
              onClick={() => {
                if (profileName.trim() && mapping) {
                  saveImportProfile(profileName.trim(), mapping);
                  toast("Perfil guardado", "success");
                }
              }}
            >
              Guardar solo el perfil
            </JButton>
            <JButton block variant="platinum" onClick={reset}>
              Empezar de nuevo
            </JButton>
          </div>
        </div>
      )}

      {step === "done" && result && outcome && (
        <div className="stack--loose stack">
          <JAlert tone={outcome.added > 0 ? "success" : "info"}>
            <strong>
              {outcome.added} movimiento{outcome.added === 1 ? "" : "s"} importado
              {outcome.added === 1 ? "" : "s"}
            </strong>
            {outcome.duplicates > 0 &&
              ` · ${outcome.duplicates} ya estaba${outcome.duplicates === 1 ? "" : "n"} y se ha${outcome.duplicates === 1 ? "" : "n"} omitido`}
            {result.skipped > 0 && ` · ${result.skipped} fila(s) en blanco`}
          </JAlert>

          {result.errors.length > 0 && (
            <div>
              <JAlert tone="warning" size="small">
                {result.errors.length} fila{result.errors.length === 1 ? "" : "s"} no se
                {result.errors.length === 1 ? "" : " han"} podido leer. El resto se ha importado.
              </JAlert>
              <div className={`list ${styles.errorList}`}>
                {result.errors.slice(0, 12).map((error) => (
                  <div className="list__item list__item--static" key={error.row}>
                    <span className="list__emoji" aria-hidden="true">
                      ⚠️
                    </span>
                    <span className="list__body">
                      <span className="list__title small">Fila {error.row + 1}</span>
                      <span className="list__meta">{error.message}</span>
                      <span className="list__meta truncate">{error.raw}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {result.transactions.length > 0 && (
            <div>
              <SectionTitle>Lo que se ha leído</SectionTitle>
              <div className="list">
                {result.transactions.slice(0, 25).map((transaction) => (
                  <div className="list__item list__item--static" key={transaction.dedupKey}>
                    <span className="list__body">
                      <span className="list__title truncate">
                        {transaction.description || "Sin concepto"}
                      </span>
                      <span className="list__meta">{formatDate(transaction.date)}</span>
                    </span>
                    <span
                      className={`amount ${transaction.amountCents >= 0 ? "amount--positive" : "amount--negative"}`}
                    >
                      {formatEurSigned(transaction.amountCents)}
                    </span>
                  </div>
                ))}
              </div>
              {result.transactions.length > 25 && (
                <p className={`small muted ${styles.moreNote}`}>
                  Y {result.transactions.length - 25} más. Están todos en Movimientos.
                </p>
              )}
            </div>
          )}

          <div className="stack--tight stack">
            {profileName.trim() && mapping && (
              <JButton
                block
                onClick={() => {
                  saveImportProfile(profileName.trim(), mapping);
                  toast(`Perfil "${profileName.trim()}" guardado`, "success");
                }}
              >
                Guardar el perfil "{profileName.trim()}"
              </JButton>
            )}
            <JButton block variant="platinum" onClick={reset}>
              Importar otro fichero
            </JButton>
          </div>
        </div>
      )}
    </>
  );
}

/** Desplegable para asignar una columna del fichero a un campo. */
function ColumnSelect({
  label,
  sniff,
  value,
  onChange,
}: {
  label: string;
  sniff: CsvSniff;
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  const header = sniff.preview[sniff.headerRow] ?? [];
  const columnCount = Math.max(...sniff.preview.map((row) => row.length), header.length);

  const options = [
    { value: NONE, label: "— ninguna —" },
    ...Array.from({ length: columnCount }, (_, index) => ({
      value: `${index}`,
      // El nombre de la cabecera ayuda mucho más que "Columna 3".
      label: header[index]?.trim() ? `${index + 1}. ${header[index]}` : `Columna ${index + 1}`,
    })),
  ];

  return (
    <Field label={label}>
      <JSelect
        value={value === null ? NONE : `${value}`}
        onValueChange={(next) => onChange(next === NONE ? null : Number(next))}
        options={options}
      />
    </Field>
  );
}

/** Las primeras filas del fichero, resaltando las columnas ya asignadas. */
function PreviewTable({ sniff, mapping }: { sniff: CsvSniff; mapping: ColumnMapping }) {
  const columnCount = Math.max(...sniff.preview.map((row) => row.length), 1);

  const roleOf = (index: number): string | null => {
    if (mapping.date === index) return "Fecha";
    if (mapping.description === index) return "Concepto";
    if (mapping.amount === index) return "Importe";
    if (mapping.debit === index) return "Cargo";
    if (mapping.credit === index) return "Abono";
    if (mapping.balance === index) return "Saldo";
    return null;
  };

  return (
    <div className={styles.previewWrap}>
      <table className={styles.preview}>
        <thead>
          <tr>
            {Array.from({ length: columnCount }, (_, index) => {
              const role = roleOf(index);
              return (
                <th key={index}>
                  {role ?? <span className="muted">col {index + 1}</span>}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sniff.preview.slice(0, 8).map((row, rowIndex) => (
            <tr key={rowIndex} data-header={rowIndex === sniff.headerRow}>
              {Array.from({ length: columnCount }, (_, index) => (
                <td key={index}>{row[index] ?? ""}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
