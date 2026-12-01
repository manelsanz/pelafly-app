/**
 * Wrappers de React sobre los Web Components de Jelly UI.
 *
 * Resuelven tres desajustes entre React y los custom elements:
 *
 * 1. Jelly emite `CustomEvent`s (`change`, `input`, `toggle`...). El `onChange`
 *    de JSX solo funciona sobre elementos nativos, asi que hay que suscribirse
 *    a mano.
 *
 * 2. Los atributos se aplican imperativamente, no por JSX. React 19, al ver un
 *    prop cuyo nombre existe como propiedad del elemento, asigna la propiedad
 *    en vez del atributo. Varias propiedades de Jelly son getters de solo
 *    lectura (`jelly-option.value`, `disabled`), donde esa asignacion falla en
 *    silencio o lanza en modo estricto. Aplicando `setAttribute` no dependemos
 *    de esa heuristica.
 *
 * 3. Los booleanos se traducen a presencia del atributo, porque Jelly los lee
 *    con `hasAttribute`: `disabled="false"` contaria como desactivado.
 *
 * Las propiedades con setter de verdad (`value`, `checked`, `selected`, `open`)
 * si se asignan como propiedad: es lo que dispara la animacion y mantiene
 * sincronizado el control nativo que Jelly lleva dentro.
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";

type Tone = "info" | "success" | "warning" | "danger";
type Size = "small" | "medium" | "large";
type Variant = "white" | "rose" | "amber" | "azure" | "mint" | "platinum" | "graphite";

type AttributeValue = string | number | boolean | undefined | null;


/**
 * Aplica atributos al elemento.
 *
 * `true` pone el atributo vacio (presente), `false`/`undefined`/`null` lo
 * quitan, y el resto se convierte a texto.
 */
function useJellyAttributes<T extends HTMLElement>(
  ref: RefObject<T | null>,
  attributes: Record<string, AttributeValue>,
) {
  // Se compara por contenido: el objeto literal es nuevo en cada render.
  const key = JSON.stringify(attributes);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    for (const [name, value] of Object.entries(attributes)) {
      if (value === undefined || value === null || value === false) {
        element.removeAttribute(name);
      } else if (value === true) {
        element.setAttribute(name, "");
      } else {
        element.setAttribute(name, String(value));
      }
    }
    // `attributes` se compara a traves de `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, key]);
}

/**
 * Escucha un evento de Jelly en el propio elemento.
 *
 * Los eventos de Jelly son `composed` y burbujean, asi que un `jelly-card` con
 * un `jelly-select` dentro veria tambien el `change` del select. El filtro por
 * `target` evita ese cruce.
 */
function useJellyEvent<T extends HTMLElement>(
  ref: RefObject<T | null>,
  event: string,
  handler: ((element: T, ev: Event) => void) | undefined,
) {
  // El handler va en una ref para no re-suscribir en cada render por culpa de
  // una funcion inline en las props.
  const saved = useRef(handler);
  useLayoutEffect(() => {
    saved.current = handler;
  });

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const listener = (ev: Event) => {
      if (ev.target !== element) return;
      saved.current?.(element, ev);
    };
    element.addEventListener(event, listener);
    return () => element.removeEventListener(event, listener);
  }, [ref, event]);
}

/**
 * Mantiene una propiedad del elemento sincronizada con una prop de React.
 *
 * Solo escribe cuando el valor difiere de verdad: asi, mientras se teclea, el
 * re-render con el mismo valor no toca el input ni mueve el cursor.
 */
function useJellyProperty<T extends HTMLElement>(
  ref: RefObject<T | null>,
  name: string,
  value: string | boolean | undefined,
) {
  useLayoutEffect(() => {
    const element = ref.current as unknown as Record<string, unknown> | null;
    if (!element || value === undefined) return;
    if (element[name] !== value) element[name] = value;
  }, [ref, name, value]);
}

/** Lee el `value` actual del elemento que ha emitido un evento. */
function valueOf(element: HTMLElement): string {
  return (element as unknown as { value: string }).value;
}

/* ------------------------------------------------------------------ acciones */

export function JButton({
  children,
  onClick,
  type = "button",
  variant,
  size,
  shape,
  block,
  disabled,
  label,
  className,
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: "button" | "submit" | "reset";
  variant?: Variant;
  size?: Size;
  shape?: "pill" | "square";
  block?: boolean;
  disabled?: boolean;
  label?: string;
  className?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  useJellyAttributes(ref, {
    type,
    variant,
    size,
    shape,
    block,
    disabled,
    label,
    class: className,
  });
  // `click` llega re-dirigido desde el <button> nativo del shadow DOM.
  useJellyEvent(ref, "click", () => onClick?.());
  return <jelly-button ref={ref}>{children}</jelly-button>;
}

export function JIconButton({
  children,
  label,
  onClick,
  disabled,
  shape,
  className,
}: {
  children: ReactNode;
  /** Obligatorio: el boton es solo un icono y necesita nombre accesible. */
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  shape?: "pill" | "square";
  className?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  useJellyAttributes(ref, { label, disabled, shape, class: className });
  useJellyEvent(ref, "click", () => onClick?.());
  return <jelly-icon-button ref={ref}>{children}</jelly-icon-button>;
}

/* ----------------------------------------------------------------- formulario */

export function JInput({
  value,
  onValueChange,
  label,
  placeholder,
  type = "text",
  size,
  disabled,
  readOnly,
  inputMode,
  className,
}: {
  value: string;
  onValueChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  type?: string;
  size?: Size;
  disabled?: boolean;
  readOnly?: boolean;
  inputMode?: string;
  className?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  // `value` va como propiedad y no como atributo: escribir el atributo en cada
  // render reemplaza el contenido del input interno y mueve el cursor.
  useJellyAttributes(ref, {
    label,
    placeholder,
    type,
    size,
    disabled,
    readonly: readOnly,
    class: className,
  });
  useJellyProperty(ref, "value", value);
  useJellyEvent(ref, "input", (element) => onValueChange(valueOf(element)));

  // `inputmode` vive en el <input> del shadow DOM, no en el host, asi que hay
  // que empujarlo hasta dentro para que el movil abra el teclado adecuado.
  useEffect(() => {
    if (!inputMode) return;
    const inner = ref.current?.shadowRoot?.querySelector("input");
    if (inner) inner.inputMode = inputMode;
  }, [inputMode]);

  return <jelly-input ref={ref} />;
}

export function JTextarea({
  value,
  onValueChange,
  label,
  placeholder,
  rows,
  size,
  disabled,
  className,
}: {
  value: string;
  onValueChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  rows?: number;
  size?: Size;
  disabled?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  useJellyAttributes(ref, { label, placeholder, rows, size, disabled, class: className });
  useJellyProperty(ref, "value", value);
  useJellyEvent(ref, "input", (element) => onValueChange(valueOf(element)));
  return <jelly-textarea ref={ref} />;
}

export type JOption = { value: string; label: string; disabled?: boolean };

/**
 * Una opcion del select.
 *
 * Es un componente propio porque `jelly-option.value` es un getter de solo
 * lectura: el valor tiene que llegar como atributo.
 */
function JellyOption({ option }: { option: JOption }) {
  const ref = useRef<HTMLElement>(null);
  useJellyAttributes(ref, { value: option.value, disabled: option.disabled });
  return <jelly-option ref={ref}>{option.label}</jelly-option>;
}

export function JSelect({
  value,
  onValueChange,
  options,
  label,
  placeholder,
  size,
  disabled,
  className,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: JOption[];
  label?: string;
  placeholder?: string;
  size?: Size;
  disabled?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  useJellyAttributes(ref, { label, placeholder, size, disabled, class: className });

  // Se sincroniza tambien con `options`: el select ignora un valor cuya opcion
  // todavia no existe, asi que hay que reintentar cuando cambia la lista.
  const optionsKey = options.map((option) => option.value).join(" ");
  useLayoutEffect(() => {
    const element = ref.current as unknown as { value: string } | null;
    if (element && element.value !== value) element.value = value;
  }, [value, optionsKey]);

  useJellyEvent(ref, "change", (element) => onValueChange(valueOf(element)));

  return (
    <jelly-select ref={ref}>
      {options.map((option) => (
        <JellyOption key={option.value} option={option} />
      ))}
    </jelly-select>
  );
}

export function JSwitch({
  checked,
  onCheckedChange,
  children,
  size,
  disabled,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  children?: ReactNode;
  size?: Size;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  useJellyAttributes(ref, { size, disabled });
  useJellyProperty(ref, "checked", checked);
  useJellyEvent(ref, "change", (element) =>
    onCheckedChange((element as unknown as { checked: boolean }).checked),
  );
  return <jelly-switch ref={ref}>{children}</jelly-switch>;
}

export function JCheckbox({
  checked,
  onCheckedChange,
  children,
  size,
  disabled,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  children?: ReactNode;
  size?: Size;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  useJellyAttributes(ref, { size, disabled });
  useJellyProperty(ref, "checked", checked);
  useJellyEvent(ref, "change", (element) =>
    onCheckedChange((element as unknown as { checked: boolean }).checked),
  );
  return <jelly-checkbox ref={ref}>{children}</jelly-checkbox>;
}

/** Un segmento. Igual que la opcion: su `value` es de solo lectura. */
function JellySegment({ option }: { option: JOption }) {
  const ref = useRef<HTMLElement>(null);
  useJellyAttributes(ref, { value: option.value, disabled: option.disabled });
  return <jelly-segment ref={ref}>{option.label}</jelly-segment>;
}

export function JSegmented({
  value,
  onValueChange,
  options,
  label,
  size,
  disabled,
  className,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: JOption[];
  label?: string;
  size?: Size;
  disabled?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  useJellyAttributes(ref, { label, size, disabled, class: className });

  const optionsKey = options.map((option) => option.value).join(" ");
  useLayoutEffect(() => {
    const element = ref.current as unknown as { value: string } | null;
    if (element && element.value !== value) element.value = value;
  }, [value, optionsKey]);

  useJellyEvent(ref, "change", (element) => onValueChange(valueOf(element)));

  return (
    <jelly-segmented ref={ref}>
      {options.map((option) => (
        <JellySegment key={option.value} option={option} />
      ))}
    </jelly-segmented>
  );
}

/* -------------------------------------------------------------- presentacion */

export function JCard({
  children,
  onClick,
  size,
  className,
}: {
  children: ReactNode;
  /** Al pasarlo, la tarjeta se vuelve pulsable (modo `squish`). */
  onClick?: () => void;
  size?: Size;
  className?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  useJellyAttributes(ref, { squish: !!onClick, size, class: className });
  useJellyEvent(ref, "click", () => onClick?.());
  return <jelly-card ref={ref}>{children}</jelly-card>;
}

export function JAlert({
  children,
  tone = "info",
  size,
  dismissible,
  onDismiss,
}: {
  children: ReactNode;
  tone?: Tone;
  size?: Size;
  dismissible?: boolean;
  onDismiss?: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  useJellyAttributes(ref, { tone, size, dismissible });
  useJellyEvent(ref, "dismiss", () => onDismiss?.());
  return <jelly-alert ref={ref}>{children}</jelly-alert>;
}

export function JBadge({
  children,
  variant,
  size,
  outline,
}: {
  children: ReactNode;
  variant?: Variant;
  size?: Size;
  outline?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  useJellyAttributes(ref, { variant, size, outline });
  return <jelly-badge ref={ref}>{children}</jelly-badge>;
}

export function JChip({
  children,
  selected,
  onToggle,
  onRemove,
  variant,
  size,
}: {
  children: ReactNode;
  selected?: boolean;
  onToggle?: (selected: boolean) => void;
  onRemove?: () => void;
  variant?: Variant;
  size?: Size;
}) {
  const ref = useRef<HTMLElement>(null);
  useJellyAttributes(ref, {
    selectable: !!onToggle,
    removable: !!onRemove,
    variant,
    size,
  });
  useJellyProperty(ref, "selected", selected);
  useJellyEvent(ref, "change", (element) =>
    onToggle?.((element as unknown as { selected: boolean }).selected),
  );
  useJellyEvent(ref, "remove", () => onRemove?.());
  return <jelly-chip ref={ref}>{children}</jelly-chip>;
}

export function JProgress({
  value,
  max = 100,
  variant,
  size,
  label,
}: {
  value: number;
  max?: number;
  variant?: Variant;
  size?: Size;
  label?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  useJellyAttributes(ref, { value, max, variant, size, label });
  return <jelly-progress ref={ref} />;
}

export function JDivider({ content, size }: { content?: string; size?: Size }) {
  const ref = useRef<HTMLElement>(null);
  useJellyAttributes(ref, { content, size });
  return <jelly-divider ref={ref} />;
}

export function JCollapsible({
  header,
  children,
  defaultOpen,
  size,
}: {
  header: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  size?: Size;
}) {
  const ref = useRef<HTMLElement>(null);
  useJellyAttributes(ref, { size });

  // `defaultOpen` solo se aplica al montar: a partir de ahi el estado abierto o
  // cerrado lo lleva el propio componente, y volver a imponerlo en cada render
  // lo cerraria en cuanto la pantalla se repintase por cualquier otra razon.
  useLayoutEffect(() => {
    if (defaultOpen && ref.current) ref.current.setAttribute("open", "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <jelly-collapsible ref={ref}>
      <span slot="header">{header}</span>
      {children}
    </jelly-collapsible>
  );
}

export function JSpinner({ label, size }: { label?: string; size?: Size }) {
  const ref = useRef<HTMLElement>(null);
  useJellyAttributes(ref, { type: "blob", label, size });
  return <jelly-spinner ref={ref} />;
}

/* ----------------------------------------------------------------- overlays */

export function JDialog({
  open,
  onClose,
  label,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useJellyAttributes(ref, { label });
  useJellyProperty(ref, "open", open);
  // El dialogo tambien se cierra con Escape o al pulsar fuera, asi que hay que
  // escuchar `close` para que el estado de React no se quede desincronizado.
  useJellyEvent(ref, "close", () => onClose());

  /*
   * Cerrar a la fuerza si React desmonta el dialogo estando abierto.
   *
   * Al abrirse, Jelly se lleva el elemento a `<body>` y deja un comentario
   * donde estaba, para devolverlo al cerrar. React no se entera: su fibra
   * sigue creyendo que el nodo cuelga del contenedor original, asi que al
   * desmontarlo llama a `removeChild` sobre un padre que ya no lo tiene y
   * revienta con "The node to be removed is not a child of this node". El
   * dialogo se queda huerfano, abierto y a pantalla completa, y la app deja
   * de responder.
   *
   * Se quita el atributo en vez de poner `open = false` porque el setter
   * anima la salida y solo devuelve el nodo a su sitio al terminar: para
   * entonces React ya lo habria intentado quitar. Sin atributo, Jelly hace su
   * limpieza en el acto y el nodo vuelve a su padre antes de que React lo
   * borre.
   *
   * Pasa al navegar con un dialogo abierto, y pasara con el gesto de volver
   * atras del sistema.
   */
  useLayoutEffect(() => {
    const element = ref.current;
    return () => element?.removeAttribute("open");
  }, []);

  return <jelly-dialog ref={ref}>{children}</jelly-dialog>;
}

/** Lanza un toast. No falla si el `jelly-toaster` aun no se ha montado. */
export function toast(message: string, tone: Tone = "info") {
  window.jellyToast?.(message, { tone });
}

/** Contenedor de los toasts. Va una sola vez, en la raiz de la app. */
export function JToaster() {
  const ref = useRef<HTMLElement>(null);
  useJellyAttributes(ref, { position: "bottom" });
  return <jelly-toaster ref={ref} />;
}

/**
 * Provee los tokens de Jelly al subarbol. Envuelve la app entera.
 *
 * `<jelly-theme>` solo alcanza a sus descendientes, asi que `html` y `body` se
 * quedaban con los tokens claros aunque la app estuviera en oscuro: el fondo
 * de la pagina seguia siendo blanco y asomaba en el rebote del scroll y por
 * detras de las franjas translucidas de arriba y abajo.
 *
 * `setThemeMode` es la via oficial de Jelly para eso: pone `data-jelly-mode`
 * en `<html>` y asegura la hoja de tokens global, con lo que `:root` pasa a
 * tener los mismos valores que el subarbol. Con "auto" quita el atributo y
 * manda `prefers-color-scheme`, que es justo lo que se quiere.
 */
export function JTheme({
  mode,
  accent,
  children,
}: {
  mode: "light" | "dark" | "auto";
  accent?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useJellyAttributes(ref, { mode, accent });

  useEffect(() => {
    // Jelly ya deja inyectada en <head> su hoja de tokens global, que trae
    // reglas para `:root[data-jelly-mode="light"|"dark"]` y un
    // `prefers-color-scheme` para cuando no hay atributo. Poniendo o quitando
    // ese atributo, `:root` acaba con los mismos valores que el subarbol.
    //
    // Es lo que hace por dentro su `setThemeMode`, pero llamarlo obligaria a
    // importar `/vendor/jelly.js`, que vive en `public/` y fuera del grafo de
    // modulos: en desarrollo Vite le añade `?import` y la peticion falla. El
    // atributo es la parte estable del contrato y no necesita el modulo.
    const root = document.documentElement;
    if (mode === "light" || mode === "dark") {
      root.setAttribute("data-jelly-mode", mode);
    } else {
      root.removeAttribute("data-jelly-mode");
    }
  }, [mode]);

  return <jelly-theme ref={ref}>{children}</jelly-theme>;
}
