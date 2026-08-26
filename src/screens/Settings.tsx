/** Ajustes: apariencia, cuentas, categorías, presupuestos y datos. */
import { useState } from "react";

import {
  JAlert,
  JButton,
  JCard,
  JDialog,
  JIconButton,
  JInput,
  JSegmented,
  JSelect,
  toast,
} from "../ui/jelly";
import { AmountField } from "../components/AmountField";
import { EmptyState, Field, PageHeader, SectionTitle } from "../components/common";
import { formatEur, type Cents } from "../lib/money";
import {
  useAccounts,
  useCategories,
  usePeople,
  useTransactions,
  useStore,
} from "../store/useStore";
import type { Account, Category } from "../store/types";

const ACCENTS: { value: string; label: string }[] = [
  { value: "mint", label: "Menta" },
  { value: "azure", label: "Azul" },
  { value: "rose", label: "Rosa" },
  { value: "amber", label: "Ámbar" },
  { value: "graphite", label: "Grafito" },
];

const ACCOUNT_KINDS: { value: Account["kind"]; label: string; emoji: string }[] = [
  { value: "bank", label: "Cuenta bancaria", emoji: "🏦" },
  { value: "card", label: "Tarjeta", emoji: "💳" },
  { value: "cash", label: "Efectivo", emoji: "💵" },
  { value: "savings", label: "Ahorro", emoji: "🐷" },
];

export function Settings() {
  const settings = useStore((state) => state.settings);
  const updateSettings = useStore((state) => state.updateSettings);
  const accounts = useAccounts();
  const categories = useCategories();
  const people = usePeople();
  const transactions = useTransactions();
  const budgets = useStore((state) => state.budgets);

  const addAccount = useStore((state) => state.addAccount);
  const removeAccount = useStore((state) => state.removeAccount);
  const addCategory = useStore((state) => state.addCategory);
  const removeCategory = useStore((state) => state.removeCategory);
  const setBudget = useStore((state) => state.setBudget);
  const loadDemoData = useStore((state) => state.loadDemoData);
  const resetAll = useStore((state) => state.resetAll);

  const [accountDialog, setAccountDialog] = useState(false);
  const [categoryDialog, setCategoryDialog] = useState(false);
  const [budgetDialog, setBudgetDialog] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const [accountName, setAccountName] = useState("");
  const [accountKind, setAccountKind] = useState<Account["kind"]>("bank");
  const [categoryName, setCategoryName] = useState("");
  const [categoryEmoji, setCategoryEmoji] = useState("🏷️");
  const [categoryKind, setCategoryKind] = useState<Category["kind"]>("expense");
  const [budgetCategoryId, setBudgetCategoryId] = useState("");
  const [budgetAmount, setBudgetAmount] = useState<Cents | null>(null);

  const expenseCategories = categories.filter((category) => category.kind === "expense");

  return (
    <>
      <PageHeader title="Ajustes" />

      <SectionTitle>Apariencia</SectionTitle>
      <div className="form">
        <Field label="Tema">
          <JSegmented
            value={settings.themeMode}
            onValueChange={(value) =>
              updateSettings({ themeMode: value as typeof settings.themeMode })
            }
            label="Tema"
            options={[
              { value: "auto", label: "Sistema" },
              { value: "light", label: "Claro" },
              { value: "dark", label: "Oscuro" },
            ]}
          />
        </Field>

        <Field label="Color de acento">
          <div className="row row--wrap" style={{ gap: 8 }}>
            {ACCENTS.map((accent) => (
              <button
                key={accent.value}
                type="button"
                aria-label={accent.label}
                aria-pressed={settings.accent === accent.value}
                onClick={() => updateSettings({ accent: accent.value })}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 14,
                  cursor: "pointer",
                  background: `var(--jelly-color-background-${accent.value})`,
                  border:
                    settings.accent === accent.value
                      ? "3px solid var(--jelly-color-foreground-default)"
                      : "1px solid var(--jelly-color-border-default)",
                }}
              />
            ))}
          </div>
        </Field>
      </div>

      <SectionTitle>Cuentas</SectionTitle>
      <div className="list">
        {accounts.map((account) => (
          <div className="list__item list__item--static" key={account.id}>
            <span className="list__emoji" aria-hidden="true">
              {account.emoji}
            </span>
            <span className="list__body">
              <span className="list__title">{account.name}</span>
              <span className="list__meta">
                {ACCOUNT_KINDS.find((kind) => kind.value === account.kind)?.label ?? account.kind}
                {" · "}
                {transactions.filter((t) => t.accountId === account.id).length} movimientos
              </span>
            </span>
            {accounts.length > 1 && (
              <JIconButton
                label={`Borrar ${account.name}`}
                onClick={() => {
                  removeAccount(account.id);
                  toast(`Cuenta "${account.name}" borrada`);
                }}
              >
                🗑
              </JIconButton>
            )}
          </div>
        ))}
      </div>
      <div style={{ marginTop: 12 }}>
        <JButton variant="platinum" block onClick={() => setAccountDialog(true)}>
          Añadir cuenta
        </JButton>
      </div>

      <SectionTitle>Presupuestos mensuales</SectionTitle>
      {Object.keys(budgets).length === 0 ? (
        <JCard>
          <EmptyState
            emoji="🎯"
            title="Sin presupuestos"
            hint="Pon un límite a una categoría y el resumen te dirá cómo vas cada mes."
          />
        </JCard>
      ) : (
        <div className="list">
          {Object.entries(budgets).map(([categoryId, limitCents]) => {
            const category = categories.find((c) => c.id === categoryId);
            return (
              <div className="list__item list__item--static" key={categoryId}>
                <span className="list__emoji" aria-hidden="true">
                  {category?.emoji ?? "🏷️"}
                </span>
                <span className="list__body">
                  <span className="list__title">{category?.name ?? "Categoría borrada"}</span>
                  <span className="list__meta">al mes</span>
                </span>
                <span className="amount">{formatEur(limitCents)}</span>
                <JIconButton
                  label={`Quitar el presupuesto de ${category?.name ?? "la categoría"}`}
                  onClick={() => setBudget(categoryId, null)}
                >
                  🗑
                </JIconButton>
              </div>
            );
          })}
        </div>
      )}
      <div style={{ marginTop: 12 }}>
        <JButton variant="platinum" block onClick={() => setBudgetDialog(true)}>
          Poner un presupuesto
        </JButton>
      </div>

      <SectionTitle>Categorías</SectionTitle>
      <div className="list">
        {categories.map((category) => (
          <div className="list__item list__item--static" key={category.id}>
            <span className="list__emoji" aria-hidden="true">
              {category.emoji}
            </span>
            <span className="list__body">
              <span className="list__title">{category.name}</span>
              <span className="list__meta">
                {category.kind === "expense" ? "Gasto" : "Ingreso"}
              </span>
            </span>
            <JIconButton
              label={`Borrar ${category.name}`}
              onClick={() => {
                removeCategory(category.id);
                toast(`"${category.name}" borrada. Sus movimientos quedan sin categoría.`);
              }}
            >
              🗑
            </JIconButton>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 12 }}>
        <JButton variant="platinum" block onClick={() => setCategoryDialog(true)}>
          Añadir categoría
        </JButton>
      </div>

      <SectionTitle>Datos</SectionTitle>
      <JAlert tone="info" size="small">
        Los datos viven solo en este dispositivo. Todavía no hay sincronización ni copia en la
        nube: si borras la app, se van con ella.
      </JAlert>
      <div className="stack--tight stack" style={{ marginTop: 12 }}>
        <p className="small muted">
          {people.length} personas · {transactions.length} movimientos · {categories.length}{" "}
          categorías
        </p>
        <JButton variant="platinum" block onClick={() => {
          loadDemoData();
          toast("Datos de ejemplo cargados", "success");
        }}>
          Cargar datos de ejemplo
        </JButton>
        <JButton variant="rose" block onClick={() => setConfirmReset(true)}>
          Borrar todo
        </JButton>
      </div>

      {/* --------------------------------------------------------- diálogos */}

      <JDialog open={accountDialog} onClose={() => setAccountDialog(false)} label="Añadir cuenta">
        <div className="dialog-body form">
          <h2 className="dialog-title">Añadir cuenta</h2>
          <Field label="Nombre">
            <JInput
              value={accountName}
              onValueChange={setAccountName}
              placeholder="Cuenta nómina, tarjeta..."
            />
          </Field>
          <Field label="Tipo">
            <JSelect
              value={accountKind}
              onValueChange={(value) => setAccountKind(value as Account["kind"])}
              options={ACCOUNT_KINDS.map((kind) => ({
                value: kind.value,
                label: `${kind.emoji} ${kind.label}`,
              }))}
            />
          </Field>
          <div className="form__actions">
            <JButton variant="platinum" onClick={() => setAccountDialog(false)}>
              Cancelar
            </JButton>
            <JButton
              onClick={() => {
                const name = accountName.trim();
                if (!name) return;
                const emoji = ACCOUNT_KINDS.find((k) => k.value === accountKind)?.emoji ?? "🏦";
                addAccount({ name, kind: accountKind, emoji });
                setAccountName("");
                setAccountDialog(false);
                toast("Cuenta añadida", "success");
              }}
            >
              Añadir
            </JButton>
          </div>
        </div>
      </JDialog>

      <JDialog
        open={categoryDialog}
        onClose={() => setCategoryDialog(false)}
        label="Añadir categoría"
      >
        <div className="dialog-body form">
          <h2 className="dialog-title">Añadir categoría</h2>
          <div className="form__row">
            <Field label="Nombre">
              <JInput value={categoryName} onValueChange={setCategoryName} placeholder="Gimnasio" />
            </Field>
            <Field label="Icono">
              <JInput value={categoryEmoji} onValueChange={setCategoryEmoji} placeholder="🏋️" />
            </Field>
          </div>
          <Field label="Tipo">
            <JSegmented
              value={categoryKind}
              onValueChange={(value) => setCategoryKind(value as Category["kind"])}
              options={[
                { value: "expense", label: "Gasto" },
                { value: "income", label: "Ingreso" },
              ]}
            />
          </Field>
          <div className="form__actions">
            <JButton variant="platinum" onClick={() => setCategoryDialog(false)}>
              Cancelar
            </JButton>
            <JButton
              onClick={() => {
                const name = categoryName.trim();
                if (!name) return;
                addCategory({ name, kind: categoryKind, emoji: categoryEmoji.trim() || "🏷️" });
                setCategoryName("");
                setCategoryEmoji("🏷️");
                setCategoryDialog(false);
                toast("Categoría añadida", "success");
              }}
            >
              Añadir
            </JButton>
          </div>
        </div>
      </JDialog>

      <JDialog open={budgetDialog} onClose={() => setBudgetDialog(false)} label="Poner presupuesto">
        <div className="dialog-body form">
          <h2 className="dialog-title">Presupuesto mensual</h2>
          <Field label="Categoría">
            <JSelect
              value={budgetCategoryId}
              onValueChange={setBudgetCategoryId}
              placeholder="Elige una categoría"
              options={expenseCategories.map((category) => ({
                value: category.id,
                label: `${category.emoji} ${category.name}`,
              }))}
            />
          </Field>
          <Field label="Límite al mes">
            <AmountField cents={budgetAmount} onChange={setBudgetAmount} />
          </Field>
          <div className="form__actions">
            <JButton variant="platinum" onClick={() => setBudgetDialog(false)}>
              Cancelar
            </JButton>
            <JButton
              onClick={() => {
                if (!budgetCategoryId || !budgetAmount) {
                  toast("Elige categoría e importe", "warning");
                  return;
                }
                setBudget(budgetCategoryId, Math.abs(budgetAmount));
                setBudgetCategoryId("");
                setBudgetAmount(null);
                setBudgetDialog(false);
                toast("Presupuesto guardado", "success");
              }}
            >
              Guardar
            </JButton>
          </div>
        </div>
      </JDialog>

      <JDialog open={confirmReset} onClose={() => setConfirmReset(false)} label="Borrar todo">
        <div className="dialog-body form">
          <h2 className="dialog-title">¿Borrar todo?</h2>
          <p>
            Se irán todos los grupos, gastos, movimientos y categorías. No hay copia de seguridad
            ni forma de recuperarlo.
          </p>
          <div className="form__actions">
            <JButton variant="platinum" onClick={() => setConfirmReset(false)}>
              Cancelar
            </JButton>
            <JButton
              variant="rose"
              onClick={() => {
                resetAll();
                setConfirmReset(false);
                toast("Todo borrado");
              }}
            >
              Sí, borrar todo
            </JButton>
          </div>
        </div>
      </JDialog>
    </>
  );
}
