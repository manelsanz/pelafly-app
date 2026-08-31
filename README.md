# Pelafly

App de gastos compartidos y control de finanzas personales.

Dos cosas en una:

- **Grupos.** Un piso, un viaje, una cena. Metes los gastos y la app calcula
  quién debe qué a quién, y el menor número de pagos para quedar en paz.
- **Cuentas.** Tus gastos e ingresos, con resumen mensual y anual, presupuestos
  por categoría e importación de extractos del banco para no teclearlos a mano.

Multiplataforma con Tauri 2: escritorio (macOS, Windows, Linux), Android e iOS
desde el mismo código.

## Stack

| Capa | Qué |
|---|---|
| Interfaz | React 19 + TypeScript, [Konsta UI](https://konstaui.com/) con tema iOS/Material elegible |
| Estado | Zustand 5, en memoria y persistido en `localStorage` |
| Cálculo | Rust (reparto de gastos, liquidación, importación, agregación) |
| Empaquetado | Tauri 2 + Vite 7 |

## Arrancar

Requisitos: Node 20+, Rust estable, y para móvil Xcode 16+ (iOS) y el SDK de
Android con un NDK (Android).

```bash
npm install

npm run tauri dev            # escritorio
npm run tauri ios dev        # iOS (simulador o dispositivo)
npm run tauri android dev    # Android
```

Android necesita el NDK localizado por variable de entorno. Ponlo en tu perfil
del shell, ajustando la versión a la que tengas instalada:

```bash
export ANDROID_HOME="$HOME/Library/Android/sdk"
export NDK_HOME="$ANDROID_HOME/ndk/27.1.12297006"
```

El dev server de Vite usa el puerto **1420** y Tauri lo espera fijo ahí
(`strictPort`), así que falla en vez de saltar a otro puerto si está ocupado.

## Ejecutar desde VS Code

En el panel *Ejecutar y depurar* (⇧⌘D) hay estas configuraciones:

| Configuración | Qué hace |
|---|---|
| **Pelafly: escritorio** | La de uso diario. Recarga en caliente del frontend y recompila Rust al guardar. |
| **Pelafly: iOS** | Detecta los simuladores arrancados y pregunta cuál usar en el terminal. |
| **Pelafly: iOS (dispositivo concreto)** | Pide el nombre y va directo, sin preguntar. |
| **Pelafly: iOS (abrir en Xcode)** | Para firmar la app o instalarla en un iPhone físico. |
| **Pelafly: Android** | Igual, con el NDK fijado a la versión verificada. |
| **Pelafly: escritorio (puntos de ruptura en Rust)** | Compila y lanza el binario bajo LLDB: breakpoints reales en el código Rust. Necesita la extensión **CodeLLDB**. |
| **Pelafly: tests de Rust** | Depura un test que falla en vez de leer asserts a ciegas. |

Tareas útiles en *Ejecutar tarea...* (⇧⌘P): `comprobar todo` (tests de Rust +
tipos + build, lo que conviene pasar antes de dar algo por terminado),
`rust:clippy` y `puerto 1420: quién lo tiene`.

### Móvil físico por wifi

Con la depuración inalámbrica activada en el móvil, en vez de perseguir la IP y
el puerto a mano:

```bash
./scripts/adb-wifi.sh          # o la tarea "android: conectar por wifi"
```

Descubre el dispositivo por mDNS, resuelve su dirección y conecta `adb`. El
puerto de la depuración inalámbrica **cambia cada vez que activas la opción**,
así que un `adb connect ip:puerto` apuntado hace unos días ya no vale.

Si `adb connect` dice `No route to host` pero el móvil responde al `ping`, el
problema no es la red: es que el servidor `adb` lleva días vivo y arrastra
estado roto. El `connect` lo ejecuta el servidor, no el comando que escribes.
El script ya lo reinicia; a mano sería `adb kill-server`.

> **El puerto 1420 tiene que estar libre.** Tauri lo exige fijo
> (`strictPort`), así que si algo lo ocupa el arranque falla con
> `Port 1420 is already in use`. La tarea `puerto 1420: quién lo tiene` te dice
> qué proceso es; no mata nada, porque puede ser de otro proyecto.

### Android y las páginas de 16 KB

Android 15 introdujo dispositivos con páginas de memoria de 16 KB y desde
Android 16 el sistema avisa al usuario si las librerías nativas de la app están
alineadas a los 4 KB de siempre (Google Play lo exige desde noviembre de 2025).
El enlazador de Rust usa 4 KB por defecto, así que se pide explícitamente en
[`src-tauri/build.rs`](src-tauri/build.rs). Para comprobarlo:

```bash
NDK="$HOME/Library/Android/sdk/ndk/27.1.12297006"
TOOLCHAIN="$NDK/toolchains/llvm/prebuilt/darwin-x86_64"
"$TOOLCHAIN/bin/llvm-readelf" -l \
  src-tauri/target/aarch64-linux-android/debug/libpelafly_lib.so | grep LOAD
```

Los segmentos LOAD tienen que decir `0x4000`, no `0x1000`.

## Tests

```bash
cd src-tauri && cargo test    # 46 tests: aritmética, importación y contrato con el frontend
npx tsc --noEmit              # tipos del frontend
npm run build                 # build de producción del frontend
```

## Por qué la lógica está en Rust

El frontend guarda los datos; Rust hace las cuentas. No es reparto de trabajo
por gusto: es la parte donde un error de redondeo o de signo se traduce en
dinero mal reclamado a un amigo, y es donde interesa tener tipos fuertes y
tests.

- **`money.rs`** — todo son enteros de céntimos, nunca `f64`. Reparte importes
  por el método del mayor resto, así que la suma de las partes es *exactamente*
  el total: 10 € entre 3 son 3,34 + 3,33 + 3,33, y no se pierde un céntimo.
  Interpreta importes de banco (`1.234,56`, `(1.234,56)`, `45,00-`, `12,50 EUR`).
- **`split.rs`** — saldos del grupo y liquidación. El algoritmo empareja al que
  más debe con al que más se le debe: nunca pasa de `n-1` transferencias. Los
  saldos de un grupo siempre suman cero, y hay un test que lo comprueba.
- **`bank_import.rs`** — importación de extractos. Detecta codificación
  (los bancos españoles exportan mucho en Windows-1252), delimitador, fila de
  cabecera y qué columna es qué. Una fila mala no aborta el fichero: se reporta
  y se sigue.
- **`stats.rs`** — agregación por mes y por categoría, y estado de los
  presupuestos.

## Estructura

```
src/
  ui/toast.tsx        Avisos emergentes (Toast de Konsta) con API de función suelta
  lib/api.ts          Puente tipado con los comandos de Rust
  lib/hooks.ts        Hooks que llaman a Rust y descartan respuestas obsoletas
  lib/money.ts        Formato e interpretación de importes
  store/              Modelo de dominio y estado (Zustand)
  ui/icons.tsx        Iconos de la cáscara (SVG a mano, sin librería)
  screens/            Resumen, Cuentas, Grupos, Configuración
  components/common   Shell de pantalla (AppPage) y piezas compartidas
  components/         Gráfica, campos de importe y formulario de gasto
src-tauri/src/        El backend descrito arriba
```

### Navegación

Cuatro secciones, y nada más en la barra inferior:

| Pestaña | Ruta | Qué hay |
|---|---|---|
| **Resumen** | `/` | Entra, sale, deudas por grupo, presupuestos y en qué se va el mes |
| **Cuentas** | `/cuentas` | Tus cuentas con su saldo y, debajo, los movimientos del mes |
| **Grupos** | `/grupos` | Los grupos y las personas con las que repartes gastos |
| **Configuración** | `/configuracion` | Apariencia, categorías, presupuestos y datos |

Importar un extracto no es un sitio donde se viva, es algo que se hace de vez en
cuando, así que cuelga de Cuentas en `/cuentas/importar`. Al ser una ruta hija,
la pestaña de Cuentas sigue encendida mientras se importa.

Cuentas y movimientos comparten pantalla porque son la misma pregunta de cerca y
de lejos: cuánto tengo y en qué se ha ido. Tocar una cuenta filtra la lista de
abajo en vez de llevar a otra pantalla.

Los saldos de cuenta se suman en TypeScript y no con el `summarize` de Rust a
propósito: aquel descarta los movimientos marcados como excluidos, que es lo
correcto para un informe de gasto, pero un traspaso entre cuentas propias sí
mueve dinero de verdad y tiene que contar para el saldo.

### Sobre Konsta UI

La interfaz usa [Konsta UI](https://konstaui.com/), que trae dos temas nativos:
**iOS** y **Material (Android)**. En Configuración se elige cuál: "auto" lo deduce de
la plataforma en `src/lib/platform.ts` mirando el user agent del WebView
(Android → material, el resto → ios), y iOS/Material lo fuerzan. El cambio es en
caliente, sin recargar, y sirve para ver los dos temas desde el escritorio.

El modo oscuro va aparte, también en Configuración ("auto" sigue al sistema), y se
aplica como clase `dark` en `<html>`, que es la que consumen los componentes de
Konsta.

Cada pantalla monta su propia `Page` de Konsta, que es el elemento con scroll, y
un `Navbar large` con el título. La `Tabbar` va fija encima de todo y las
páginas le reservan su hueco con la clase `page-with-tabbar`. El `Navbar` tiene
que ser hijo directo de la `Page`: Konsta engancha el colapso del título grande
al scroll de su nodo padre.

Los iconos de la barra inferior y de los botones de borrar son SVG escritos a
mano en `src/ui/icons.tsx`, no una librería: hacen falta ocho. Los emojis que
siguen saliendo por la app son otra cosa: son datos que elige el usuario para
sus categorías, cuentas y grupos.

Konsta v5 se construye con Tailwind CSS v4: `styles.css` importa
`konsta/react/theme.css` tras `tailwindcss` (plugin `@tailwindcss/vite`) y las
clases que usan los componentes se generan al compilar.

`styles.css` se queda con lo que no tiene componente en Konsta ni utilidad en
Tailwind: la gráfica de barras, el desglose por categorías, el selector de mes y
los selectores de icono y de color. Las superficies, los textos y los bordes salen de los tokens
de Konsta; mantener una paleta propia en paralelo era la forma segura de que el
modo oscuro acabase a medias en cuanto los dos juegos se separasen.

Un detalle que muerde: Konsta compone sus clases con `tailwind-merge`, que no
reconoce sus propias utilidades (`mx-safe-4`, `bottom-safe-4`...) como
conflictos. Sobrescribirlas con `className` no siempre gana; cuando hace falta,
va por `style` en línea (lo hace el toast para subirse por encima de la Tabbar).

El color de acento elegido en Configuración funciona con la paleta "brand" de Konsta:
cada acento define un `--color-brand-*` y se activa poniendo la clase
`k-color-brand-<nombre>` en la raíz; Konsta genera toda la paleta derivada. Ojo
con `--k-color-primary` y compañía: ya vienen como `rgb(r g b)` completo, así
que se usan tal cual, sin envolver en `rgb()`.

## Estado y siguientes pasos

Ahora mismo **los datos viven solo en este dispositivo**. No hay base de datos
ni sincronización: el estado está en Zustand y se guarda en `localStorage` entre
arranques (una línea de middleware, `PERSIST` en `src/store/useStore.ts`).

El modelo ya está preparado para lo que viene, para no tener que migrar datos
existentes después:

- ids UUID, no contadores: dos móviles sin conexión no pueden generar el mismo id
- `createdAt` / `updatedAt` en todo, para resolver conflictos
- borrado lógico con `deletedAt`, para poder propagar un borrado

Pendiente, por orden:

1. **Persistencia real** con SQLite (`tauri-plugin-sql`). Los comandos pasarían
   a leer del disco en vez de recibir los datos como argumento; las pantallas no
   cambian.
2. **Compartir grupos** entre móviles: primero exportar/importar o QR, y después
   sincronización de verdad con backend.
3. **Más formatos de importación**: Excel (`.xlsx`) y Norma 43, si tu banco no da
   CSV.
4. **Categorización automática** de los movimientos importados por reglas sobre
   el concepto.
