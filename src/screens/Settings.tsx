/** Configuración: apariencia, categorías, presupuestos y datos. */
import { useState, type CSSProperties } from "react";
import {
  Block,
  Button,
  Dialog,
  DialogButton,
  List,
  ListButton,
  ListInput,
  ListItem,
  Segmented,
  SegmentedButton,
} from "konsta/react";

import { toast } from "../ui/toast";
import { IconTrash } from "../ui/icons";
import { AmountField } from "../components/AmountField";
import {
  Alert,
  Amount,
  AppPage,
  DANGER_COLORS,
  EmptyState,
  MediaEmoji,
  PopupPage,
  SectionTitle,
} from "../components/common";
import { detectKonstaTheme } from "../lib/platform";
import { formatEur, type Cents } from "../lib/money";
import {
  useCategories,
  usePeople,
  useTransactions,
  useStore,
} from "../store/useStore";
import type { Category, Settings as SettingsData } from "../store/types";

const ACCENTS: { value: string; label: string }[] = [
  { value: "mint", label: "Menta" },
  { value: "azure", label: "Azul" },
  { value: "rose", label: "Rosa" },
  { value: "amber", label: "Ámbar" },
  { value: "graphite", label: "Grafito" },
];

const UI_THEMES: { value: SettingsData["uiTheme"]; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "ios", label: "iOS" },
  { value: "material", label: "Material" },
];

const THEME_MODES: { value: SettingsData["themeMode"]; label: string }[] = [
  { value: "auto", label: "Sistema" },
  { value: "light", label: "Claro" },
  { value: "dark", label: "Oscuro" },
];

export function Settings() {
  const settings = useStore((state) => state.settings);
  const updateSettings = useStore((state) => state.updateSettings);
  const categories = useCategories();
  const people = usePeople();
  const transactions = useTransactions();
  const budgets = useStore((state) => state.budgets);

  const addCategory = useStore((state) => state.addCategory);
  const removeCategory = useStore((state) => state.removeCategory);
  const setBudget = useStore((state) => state.setBudget);
  const loadDemoData = useStore((state) => state.loadDemoData);
  const resetAll = useStore((state) => state.resetAll);

  const [categoryPopup, setCategoryPopup] = useState(false);
  const [budgetPopup, setBudgetPopup] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const [categoryName, setCategoryName] = useState("");
  const [categoryEmoji, setCategoryEmoji] = useState("🏷️");
  const [categoryKind, setCategoryKind] = useState<Category["kind"]>("expense");
  const [budgetCategoryId, setBudgetCategoryId] = useState("");
  const [budgetAmount, setBudgetAmount] = useState<Cents | null>(null);

  const expenseCategories = categories.filter((category) => category.kind === "expense");

  return (
    <AppPage title="Configuración">
      <SectionTitle>Apariencia</SectionTitle>
      <Block strong inset className="space-y-5">
        <Setting
          label="Tema"
          hint={
            settings.uiTheme === "auto"
              ? `Auto en esta pantalla es ${detectKonstaTheme() === "ios" ? "iOS" : "Material"}.`
              : undefined
          }
        >
          <Segmented rounded>
            {UI_THEMES.map((option) => (
              <SegmentedButton
                key={option.value}
                active={settings.uiTheme === option.value}
                onClick={() => updateSettings({ uiTheme: option.value })}
              >
                {option.label}
              </SegmentedButton>
            ))}
          </Segmented>
        </Setting>

        <Setting label="Modo">
          <Segmented rounded>
            {THEME_MODES.map((option) => (
              <SegmentedButton
                key={option.value}
                active={settings.themeMode === option.value}
                onClick={() => updateSettings({ themeMode: option.value })}
              >
                {option.label}
              </SegmentedButton>
            ))}
          </Segmented>
        </Setting>

        <Setting label="Color de acento">
          <div className="flex flex-wrap gap-2">
            {ACCENTS.map((accent) => (
              <button
                key={accent.value}
                type="button"
                className="swatch"
                aria-label={accent.label}
                aria-pressed={settings.accent === accent.value}
                style={{ "--swatch-color": `var(--accent-${accent.value})` } as CSSProperties}
                onClick={() => updateSettings({ accent: accent.value })}
              />
            ))}
          </div>
        </Setting>
      </Block>

      <SectionTitle>Presupuestos mensuales</SectionTitle>
      {Object.keys(budgets).length === 0 ? (
        <Block strong inset>
          <EmptyState
            emoji="🎯"
            title="Sin presupuestos"
            hint="Pon un límite a una categoría y el resumen te dirá cómo vas cada mes."
          />
        </Block>
      ) : (
        <List strong inset dividers>
          {Object.entries(budgets).map(([categoryId, limitCents]) => {
            const category = categories.find((c) => c.id === categoryId);
            return (
              <ListItem
                key={categoryId}
                title={category?.name ?? "Categoría borrada"}
                after={
                  <span className="flex items-center gap-2">
                    <Amount>{formatEur(limitCents)}</Amount>
                    <Button
                      clear
                      small
                      aria-label={`Quitar el presupuesto de ${category?.name ?? "la categoría"}`}
                      onClick={() => setBudget(categoryId, null)}
                    >
                      <IconTrash width={20} height={20} />
                    </Button>
                  </span>
                }
                footer="al mes"
                media={<MediaEmoji>{category?.emoji ?? "🏷️"}</MediaEmoji>}
              />
            );
          })}
        </List>
      )}
      <List strong inset>
        <ListButton onClick={() => setBudgetPopup(true)}>Poner un presupuesto</ListButton>
      </List>

      <SectionTitle>Categorías</SectionTitle>
      <List strong inset dividers>
        {categories.map((category) => (
          <ListItem
            key={category.id}
            title={category.name}
            after={
              <Button
                clear
                small
                aria-label={`Borrar ${category.name}`}
                onClick={() => {
                  removeCategory(category.id);
                  toast(`"${category.name}" borrada. Sus movimientos quedan sin categoría.`);
                }}
              >
                <IconTrash width={20} height={20} />
              </Button>
            }
            footer={category.kind === "expense" ? "Gasto" : "Ingreso"}
            media={<MediaEmoji>{category.emoji}</MediaEmoji>}
          />
        ))}
        <ListButton onClick={() => setCategoryPopup(true)}>Añadir categoría</ListButton>
      </List>

      <SectionTitle>Datos</SectionTitle>
      <Alert tone="info">
        Los datos viven solo en este dispositivo. Todavía no hay sincronización ni copia en la nube:
        si borras la app, se van con ella.
      </Alert>
      <Block className="space-y-2.5">
        <p className="text-xs opacity-60">
          {people.length} personas · {transactions.length} movimientos · {categories.length}{" "}
          categorías
        </p>
        <Button
          tonal
          rounded
          large
          onClick={() => {
            loadDemoData();
            toast("Datos de ejemplo cargados", "success");
          }}
        >
          Cargar datos de ejemplo
        </Button>
        <Button colors={DANGER_COLORS} rounded large onClick={() => setConfirmReset(true)}>
          Borrar todo
        </Button>
      </Block>

      {/* ---------------------------------------------------------- popups */}

      <FormPopup
        opened={categoryPopup}
        title="Añadir categoría"
        onClose={() => setCategoryPopup(false)}
        submitLabel="Añadir"
        onSubmit={() => {
          const name = categoryName.trim();
          if (!name) {
            toast("Ponle un nombre a la categoría", "warning");
            return;
          }
          addCategory({ name, kind: categoryKind, emoji: categoryEmoji.trim() || "🏷️" });
          setCategoryName("");
          setCategoryEmoji("🏷️");
          setCategoryPopup(false);
          toast("Categoría añadida", "success");
        }}
      >
        <List strong inset>
          <ListInput
            label="Nombre"
            value={categoryName}
            placeholder="Gimnasio"
            onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
              setCategoryName(event.currentTarget.value)
            }
          />
          <ListInput
            label="Icono"
            value={categoryEmoji}
            placeholder="🏋️"
            onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
              setCategoryEmoji(event.currentTarget.value)
            }
          />
        </List>
        <SectionTitle>Tipo</SectionTitle>
        <Block>
          <Segmented rounded outline>
            <SegmentedButton
              active={categoryKind === "expense"}
              onClick={() => setCategoryKind("expense")}
            >
              Gasto
            </SegmentedButton>
            <SegmentedButton
              active={categoryKind === "income"}
              onClick={() => setCategoryKind("income")}
            >
              Ingreso
            </SegmentedButton>
          </Segmented>
        </Block>
      </FormPopup>

      <FormPopup
        opened={budgetPopup}
        title="Presupuesto mensual"
        onClose={() => setBudgetPopup(false)}
        submitLabel="Guardar"
        onSubmit={() => {
          if (!budgetCategoryId || !budgetAmount) {
            toast("Elige categoría e importe", "warning");
            return;
          }
          setBudget(budgetCategoryId, Math.abs(budgetAmount));
          setBudgetCategoryId("");
          setBudgetAmount(null);
          setBudgetPopup(false);
          toast("Presupuesto guardado", "success");
        }}
      >
        <List strong inset>
          <ListInput
            label="Categoría"
            type="select"
            dropdown
            value={budgetCategoryId}
            onChange={(event: React.ChangeEvent<HTMLSelectElement>) =>
              setBudgetCategoryId(event.currentTarget.value)
            }
          >
            <option value="" disabled>
              Elige una categoría
            </option>
            {expenseCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.emoji} {category.name}
              </option>
            ))}
          </ListInput>
          <AmountField label="Límite al mes" cents={budgetAmount} onChange={setBudgetAmount} />
        </List>
      </FormPopup>

      <Dialog
        opened={confirmReset}
        onBackdropClick={() => setConfirmReset(false)}
        title="¿Borrar todo?"
        content="Se irán todos los grupos, gastos, movimientos y categorías. No hay copia de seguridad ni forma de recuperarlo."
        buttons={
          <>
            <DialogButton onClick={() => setConfirmReset(false)}>Cancelar</DialogButton>
            <DialogButton
              strong
              onClick={() => {
                resetAll();
                setConfirmReset(false);
                toast("Todo borrado");
              }}
            >
              Sí, borrar todo
            </DialogButton>
          </>
        }
      />
    </AppPage>
  );
}

/** Una fila de ajuste: etiqueta pequeña arriba y el control debajo. */
function Setting({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-2 text-xs opacity-60">{label}</div>
      {children}
      {hint && <div className="mt-2 text-xs opacity-60">{hint}</div>}
    </div>
  );
}

/** Popup de alta con un único botón de confirmar: el patrón de esta pantalla. */
function FormPopup({
  opened,
  title,
  submitLabel,
  onClose,
  onSubmit,
  children,
}: {
  opened: boolean;
  title: string;
  submitLabel: string;
  onClose: () => void;
  onSubmit: () => void;
  children: React.ReactNode;
}) {
  return (
    <PopupPage opened={opened} title={title} onClose={onClose}>
      {children}
      <Block>
        <Button large rounded onClick={onSubmit}>
          {submitLabel}
        </Button>
      </Block>
    </PopupPage>
  );
}
