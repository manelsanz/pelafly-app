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
  Block,
  BlockFooter,
  Button,
  Card,
  List,
  ListInput,
  ListItem,
  NavbarBackLink,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Toggle,
} from "konsta/react";

import { toast } from "../ui/toast";
import {
  Alert,
  Amount,
  AppPage,
  Collapsible,
  EmptyState,
  MediaEmoji,
  SectionTitle,
} from "../components/common";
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
  const fileInput = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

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
        toast(
          `${added.added} movimiento${added.added === 1 ? "" : "s"} importado${added.added === 1 ? "" : "s"}`,
          "success",
        );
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
    <AppPage
      title="Importar"
      left={<NavbarBackLink text="Cuentas" onClick={() => navigate("/cuentas")} />}
    >
      {step === "pick" && (
        <>
          <Block strong inset>
            <EmptyState
              emoji="📥"
              title="Elige un fichero del banco"
              hint="Exporta tus movimientos desde la web o la app del banco en CSV (o TXT separado por tabuladores) y súbelo aquí. Se detectan solos el separador, la codificación y las columnas."
            />
          </Block>

          <Block>
            <Button large rounded onClick={() => fileInput.current?.click()}>
              {busy ? "Leyendo..." : "Elegir fichero"}
            </Button>
          </Block>

          <input
            ref={fileInput}
            type="file"
            className="hidden"
            accept=".csv,.txt,.tsv,text/csv,text/plain"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) void onFile(file);
            }}
          />

          {profiles.length > 0 && (
            <>
              <SectionTitle>Perfiles guardados</SectionTitle>
              <List strong inset dividers>
                {profiles.map((profile) => (
                  <ListItem
                    key={profile.id}
                    title={profile.name}
                    footer="Se aplicará solo si el nombre del fichero lo menciona"
                    media={<MediaEmoji>🏦</MediaEmoji>}
                  />
                ))}
              </List>
            </>
          )}
        </>
      )}

      {step === "map" && sniff && mapping && (
        <>
          <Alert tone="info">
            <strong>{fileName}</strong> · {sniff.totalRows} filas · codificación {sniff.encoding} ·
            separador {sniff.delimiter === "\t" ? "tabulador" : `"${sniff.delimiter}"`}
          </Alert>

          <SectionTitle>Vista previa</SectionTitle>
          <PreviewTable sniff={sniff} mapping={mapping} />

          <SectionTitle>Qué es cada columna</SectionTitle>
          <List strong inset>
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
                  value === null ? { amount: null } : { amount: value, debit: null, credit: null },
                )
              }
            />
          </List>

          <Collapsible header="El banco separa cargos y abonos en dos columnas">
            <List strong inset>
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
            </List>
          </Collapsible>

          <List strong inset>
            <ColumnSelect
              label="Saldo (opcional)"
              sniff={sniff}
              value={mapping.balance}
              onChange={(value) => patchMapping({ balance: value })}
            />
          </List>

          <Collapsible header="Ajustes finos">
            <List strong inset>
              <ListInput
                label="Decimales"
                type="select"
                dropdown
                value={mapping.decimal}
                onChange={(event: React.ChangeEvent<HTMLSelectElement>) =>
                  patchMapping({ decimal: event.currentTarget.value as ColumnMapping["decimal"] })
                }
              >
                <option value="auto">Detectar solo</option>
                <option value="comma">Coma decimal (1.234,56)</option>
                <option value="dot">Punto decimal (1,234.56)</option>
              </ListInput>
              <ListInput
                label="Filas de cabecera a saltar"
                type="text"
                inputMode="numeric"
                value={`${mapping.skipRows}`}
                onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
                  const parsed = Number.parseInt(event.currentTarget.value, 10);
                  patchMapping({ skipRows: Number.isFinite(parsed) ? Math.max(0, parsed) : 0 });
                }}
              />
              <ListItem
                label
                title="La primera fila útil son nombres de columna"
                after={
                  <Toggle
                    component="div"
                    checked={mapping.hasHeader}
                    onChange={() => patchMapping({ hasHeader: !mapping.hasHeader })}
                  />
                }
              />
              <ListItem
                label
                title="Invertir el signo"
                footer="Para bancos que exportan los gastos en positivo."
                after={
                  <Toggle
                    component="div"
                    checked={mapping.invertSign}
                    onChange={() => patchMapping({ invertSign: !mapping.invertSign })}
                  />
                }
              />
            </List>
          </Collapsible>

          <SectionTitle>Dónde van</SectionTitle>
          <List strong inset>
            <ListInput
              label="Cuenta"
              type="select"
              dropdown
              value={accountId}
              onChange={(event: React.ChangeEvent<HTMLSelectElement>) =>
                setAccountId(event.currentTarget.value)
              }
            >
              <option value="" disabled>
                Elige una cuenta
              </option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.emoji} {account.name}
                </option>
              ))}
            </ListInput>

            <ListInput
              label="Categoría por defecto (opcional)"
              type="select"
              dropdown
              value={categoryId}
              onChange={(event: React.ChangeEvent<HTMLSelectElement>) =>
                setCategoryId(event.currentTarget.value)
              }
            >
              <option value="">Dejar sin categoría</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.emoji} {category.name}
                </option>
              ))}
            </ListInput>

            <ListInput
              label="Guardar este mapeo como perfil"
              value={profileName}
              placeholder="BBVA, Santander..."
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setProfileName(event.currentTarget.value)
              }
            />
          </List>
          <BlockFooter>
            Se reaplicará solo cuando el nombre del fichero contenga ese texto.
          </BlockFooter>

          <Block className="space-y-2.5">
            <Button large rounded onClick={() => void runImport()}>
              {busy ? "Importando..." : "Importar movimientos"}
            </Button>
            <Button
              tonal
              rounded
              large
              onClick={() => {
                if (profileName.trim() && mapping) {
                  saveImportProfile(profileName.trim(), mapping);
                  toast("Perfil guardado", "success");
                }
              }}
            >
              Guardar solo el perfil
            </Button>
            <Button tonal rounded large onClick={reset}>
              Empezar de nuevo
            </Button>
          </Block>
        </>
      )}

      {step === "done" && result && outcome && (
        <>
          <Alert tone={outcome.added > 0 ? "success" : "info"}>
            <strong>
              {outcome.added} movimiento{outcome.added === 1 ? "" : "s"} importado
              {outcome.added === 1 ? "" : "s"}
            </strong>
            {outcome.duplicates > 0 &&
              ` · ${outcome.duplicates} ya estaba${outcome.duplicates === 1 ? "" : "n"} y se ha${outcome.duplicates === 1 ? "" : "n"} omitido`}
            {result.skipped > 0 && ` · ${result.skipped} fila(s) en blanco`}
          </Alert>

          {result.errors.length > 0 && (
            <>
              <Alert tone="warning">
                {result.errors.length} fila{result.errors.length === 1 ? "" : "s"} no se
                {result.errors.length === 1 ? "" : " han"} podido leer. El resto se ha importado.
              </Alert>
              <List strong inset dividers>
                {result.errors.slice(0, 12).map((error) => (
                  <ListItem
                    key={error.row}
                    title={`Fila ${error.row + 1}`}
                    footer={
                      <>
                        {error.message}
                        <br />
                        <span className="block truncate">{error.raw}</span>
                      </>
                    }
                    media={<MediaEmoji>⚠️</MediaEmoji>}
                  />
                ))}
              </List>
            </>
          )}

          {result.transactions.length > 0 && (
            <>
              <SectionTitle>Lo que se ha leído</SectionTitle>
              <List strong inset dividers>
                {result.transactions.slice(0, 25).map((transaction) => (
                  <ListItem
                    key={transaction.dedupKey}
                    title={transaction.description || "Sin concepto"}
                    after={
                      <Amount tone={transaction.amountCents >= 0 ? "positive" : "negative"}>
                        {formatEurSigned(transaction.amountCents)}
                      </Amount>
                    }
                    footer={formatDate(transaction.date)}
                  />
                ))}
              </List>
              {result.transactions.length > 25 && (
                <BlockFooter>
                  Y {result.transactions.length - 25} más. Están todos en Movimientos.
                </BlockFooter>
              )}
            </>
          )}

          <Block className="space-y-2.5">
            {profileName.trim() && mapping && (
              <Button
                rounded
                large
                onClick={() => {
                  saveImportProfile(profileName.trim(), mapping);
                  toast(`Perfil "${profileName.trim()}" guardado`, "success");
                }}
              >
                Guardar el perfil "{profileName.trim()}"
              </Button>
            )}
            <Button tonal rounded large onClick={reset}>
              Importar otro fichero
            </Button>
            <Button tonal rounded large onClick={() => navigate("/cuentas")}>
              Ver los movimientos
            </Button>
          </Block>
        </>
      )}
    </AppPage>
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

  return (
    <ListInput
      label={label}
      type="select"
      dropdown
      value={value === null ? NONE : `${value}`}
      onChange={(event: React.ChangeEvent<HTMLSelectElement>) =>
        onChange(event.currentTarget.value === NONE ? null : Number(event.currentTarget.value))
      }
    >
      <option value={NONE}>— ninguna —</option>
      {Array.from({ length: columnCount }, (_, index) => (
        <option key={index} value={`${index}`}>
          {/* El nombre de la cabecera ayuda mucho más que "Columna 3". */}
          {header[index]?.trim() ? `${index + 1}. ${header[index]}` : `Columna ${index + 1}`}
        </option>
      ))}
    </ListInput>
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

  // La tabla es más ancha que la pantalla casi siempre: scrollea por su cuenta
  // dentro de la tarjeta en vez de estirar la página entera.
  return (
    <Card contentWrap={false} className="overflow-x-auto">
      <Table>
        <TableHead>
          <TableRow header>
            {Array.from({ length: columnCount }, (_, index) => {
              const role = roleOf(index);
              return (
                <TableCell key={index} header className="h-9 whitespace-nowrap px-3">
                  {role ?? <span className="opacity-50">col {index + 1}</span>}
                </TableCell>
              );
            })}
          </TableRow>
        </TableHead>
        <TableBody>
          {sniff.preview.slice(0, 8).map((row, rowIndex) => (
            <TableRow key={rowIndex}>
              {Array.from({ length: columnCount }, (_, index) => (
                <TableCell
                  key={index}
                  className={`h-9 max-w-48 truncate px-3 text-xs ${rowIndex === sniff.headerRow ? "font-bold" : ""}`}
                >
                  {row[index] ?? ""}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
