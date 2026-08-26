fn main() {
    align_native_libs_for_android();
    tauri_build::build()
}

/// Alinea los segmentos de la librería nativa a 16 KB en Android.
///
/// Android 15 introdujo dispositivos con páginas de memoria de 16 KB, y a
/// partir de Android 16 el sistema avisa al usuario de que la app "no es
/// compatible con 16 KB" si sus librerías nativas están alineadas a los 4 KB de
/// siempre. Google Play además lo exige desde noviembre de 2025.
///
/// El enlazador que invoca Rust usa 4 KB por defecto, así que hay que pedirlo
/// explícitamente. Se hace desde aquí y no desde `.cargo/config.toml` porque
/// `RUSTFLAGS` en el entorno tiene prioridad sobre la configuración de cargo y
/// lo dejaría sin efecto: un argumento emitido por el script de compilación se
/// aplica siempre.
///
/// Se comprueba sobre el `.so` resultante; los segmentos LOAD tienen que decir
/// `0x4000` y no `0x1000`:
///
/// ```text
/// llvm-readelf -l libpelafly_lib.so | grep LOAD
/// ```
fn align_native_libs_for_android() {
    // Lo pone cargo con el sistema operativo del objetivo que se compila.
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("android") {
        println!("cargo:rustc-link-arg=-Wl,-z,max-page-size=16384");
    }
}
