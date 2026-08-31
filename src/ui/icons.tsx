/**
 * Iconos de la interfaz.
 *
 * Son SVG escritos a mano y no una librería: hacen falta ocho, todos de trazo,
 * y meter un paquete de mil iconos en una app que se empaqueta para móvil sale
 * caro para lo que se usa.
 *
 * Van a `currentColor` y sin tamaño propio para que quien los coloque decida
 * las dos cosas con clases. El grosor de trazo es el mismo en todos: mezclar
 * grosores es lo que hace que un juego de iconos parezca prestado.
 *
 * Ojo con no confundirlos con los emojis que salen por la app: esos son datos
 * (el icono que el usuario le pone a una categoría, a un grupo o a una cuenta)
 * y los elige él. Estos son la cáscara de la interfaz.
 */
import type { SVGProps } from "react";

function Icon({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

/** Resumen: barras de un gráfico sobre su eje. */
export function IconSummary(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M3.5 20.5h17" />
      <path d="M7 20.5v-5.5" />
      <path d="M12 20.5v-11" />
      <path d="M17 20.5v-7.5" />
    </Icon>
  );
}

/** Cuentas: una cartera. */
export function IconAccounts(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h11.75a1 1 0 0 1 1 1v2" />
      <path d="M3 7.5v9A2.5 2.5 0 0 0 5.5 19h13a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 18.5 8h-13" />
      <circle cx="16" cy="13.5" r="1.15" />
    </Icon>
  );
}

/** Grupos: dos personas. */
export function IconGroups(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <circle cx="9" cy="8" r="3.25" />
      <path d="M3.25 19.5a5.75 5.75 0 0 1 11.5 0" />
      <path d="M16.25 5.35a3.25 3.25 0 0 1 0 5.3" />
      <path d="M17.5 14.6a5.75 5.75 0 0 1 3.25 4.9" />
    </Icon>
  );
}

/** Configuración: mandos deslizantes, que a 24px se leen mejor que un engranaje. */
export function IconSettings(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M3.5 6.5h9.5M18.5 6.5h2" />
      <circle cx="15.75" cy="6.5" r="2.25" />
      <path d="M3.5 17.5h9.5M18.5 17.5h2" />
      <circle cx="15.75" cy="17.5" r="2.25" />
      <path d="M20.5 12h-9.5M5.75 12h-2.25" />
      <circle cx="8.25" cy="12" r="2.25" />
    </Icon>
  );
}

/** Importar: algo que entra y aterriza en una bandeja. */
export function IconImport(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M12 3.5v10" />
      <path d="M8 10l4 3.5 4-3.5" />
      <path d="M4 15.5v3A2 2 0 0 0 6 20.5h12a2 2 0 0 0 2-2v-3" />
    </Icon>
  );
}

export function IconChevronLeft(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M14.5 5.5 8 12l6.5 6.5" />
    </Icon>
  );
}

export function IconChevronRight(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M9.5 5.5 16 12l-6.5 6.5" />
    </Icon>
  );
}

export function IconTrash(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M4 7h16" />
      <path d="M9.5 7V5.5A1.5 1.5 0 0 1 11 4h2a1.5 1.5 0 0 1 1.5 1.5V7" />
      <path d="M6.5 7l.75 11.15A2 2 0 0 0 9.25 20h5.5a2 2 0 0 0 2-1.85L17.5 7" />
      <path d="M10.5 11v5M13.5 11v5" />
    </Icon>
  );
}
