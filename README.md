# Pelafly

App de gastos compartidos y control de finanzas personales.

Dos cosas en una:

- **Grupos.** Un piso, un viaje, una cena. Metes los gastos y la app calcula
  quién debe qué a quién, y el menor número de pagos para quedar en paz.
- **Movimientos.** Tus gastos e ingresos, con resumen mensual y anual,
  presupuestos por categoría e importación de extractos del banco para no
  teclearlos a mano.

Multiplataforma con Tauri 2: escritorio (macOS, Windows, Linux), Android e iOS
desde el mismo código.

## Stack

| Capa | Qué |
|---|---|
| Interfaz | React 19 + TypeScript, [Jelly UI](https://jelly-ui.com/) (Web Components) |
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
  ui/jelly.tsx        Wrappers de React sobre los Web Components de Jelly
  lib/api.ts          Puente tipado con los comandos de Rust
  lib/hooks.ts        Hooks que llaman a Rust y descartan respuestas obsoletas
  lib/money.ts        Formato e interpretación de importes
  store/              Modelo de dominio y estado (Zustand)
  screens/            Resumen, Grupos, Movimientos, Importar, Ajustes
  components/         Piezas compartidas (gráfica, campos, tarjetas)
public/vendor/
  jelly.js            Jelly UI vendorizado
src-tauri/src/        El backend descrito arriba
```

### Sobre Jelly UI

Jelly se distribuye como un `<script>` a `jelly-ui.com`. Aquí está
**vendorizado** en `public/vendor/jelly.js`: una app móvil tiene que arrancar
sin red, y un CDN la dejaría sin interfaz en modo avión. Para actualizarla:

```bash
curl -sL https://jelly-ui.com/dist/jelly.js -o public/vendor/jelly.js
```

Un detalle con el que hay que contar al maquetar: **cada componente de Jelly
lleva dentro un `<canvas>` que se sale unos 30 px del elemento**, porque el
efecto de gelatina necesita sitio para abultarse al pulsarlo. En un componente
a todo el ancho eso empuja el documento de lado y la app se puede arrastrar. Por
eso el contenedor con scroll lleva `overflow-x: hidden`.

Y por eso mismo la app tiene **un único elemento con scroll** (`.app__main`):
la página en sí lleva `overflow: hidden` y la barra de navegación es un hijo más
de la columna, no algo fijo.

Los diálogos no llevan scroll propio, porque `jelly-dialog` ya trae el suyo
dentro del shadow DOM (`::part(dialog)`, `overflow: auto` en los dos ejes).
Añadirle otro daba dos barras anidadas. Pero ese contenedor sufre el mismo
problema de los canvas, así que hay dos ajustes en `styles.css`:

- `jelly-dialog::part(dialog) { overflow-x: hidden }` para el eje horizontal.
- `padding-bottom` en `.dialog-body`, para que el canvas del último botón quede
  dentro de la caja. **No se puede recortar** con `overflow: clip`: el
  desplegable de `jelly-select` vive dentro de ese contenedor y no porteado al
  `<body>`, así que recortarlo lo dejaría cortado al abrirse.

Sus componentes son Web Components, no componentes de React, así que hay una
capa de wrappers en `src/ui/jelly.tsx` que resuelve tres desajustes: los
`CustomEvent` que React no cablea solo, los atributos (que se aplican
imperativamente, porque React 19 asignaría propiedades que en Jelly son de solo
lectura) y los booleanos, que Jelly lee por presencia del atributo. Usa siempre
los wrappers (`JButton`, `JInput`, ...) y no las etiquetas `<jelly-*>` directas.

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
