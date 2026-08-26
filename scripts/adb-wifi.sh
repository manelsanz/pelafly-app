#!/usr/bin/env bash
#
# Conecta adb al móvil por depuración inalámbrica, sin teclear IP ni puerto.
#
# Android anuncia la depuración inalámbrica por mDNS, así que el móvil se puede
# descubrir en vez de perseguirlo: el puerto cambia cada vez que activas la
# opción, y la IP cada vez que el router renueva el DHCP.
#
# Se usa `dns-sd` (el Bonjour de macOS) y no `adb mdns services` porque el
# descubrimiento mDNS propio de adb no funciona de forma fiable en macOS: aquí
# devuelve una lista vacía mientras `dns-sd` sí ve el dispositivo.
#
# Uso: scripts/adb-wifi.sh
#
# Requisitos en el móvil: Opciones de desarrollador > Depuración inalámbrica
# activada, y el dispositivo ya emparejado con este Mac ("Vincular dispositivo
# con código de emparejamiento", una única vez).

set -uo pipefail

ADB="${ANDROID_HOME:-$HOME/Library/Android/sdk}/platform-tools/adb"
ESPERA_MDNS=4

if [ ! -x "$ADB" ]; then
  echo "No encuentro adb en $ADB" >&2
  echo "Ajusta ANDROID_HOME o instala las platform-tools del SDK de Android." >&2
  exit 1
fi

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

# `dns-sd` no termina por su cuenta: se le da un margen y se corta.
sondear() {
  local tipo="$1" salida="$2"
  shift 2
  dns-sd "$@" > "$salida" 2>&1 &
  local pid=$!
  sleep "$ESPERA_MDNS"
  kill "$pid" 2>/dev/null
  wait "$pid" 2>/dev/null
}

echo "Buscando dispositivos con depuración inalámbrica..."
sondear browse "$tmp/browse" -B _adb-tls-connect._tcp

# El nombre de instancia es el último campo de las líneas "Add".
instancia="$(awk '$2 == "Add" { print $NF }' "$tmp/browse" | tail -1)"

if [ -z "$instancia" ]; then
  echo
  echo "No he visto ningún dispositivo. Comprueba, por orden:" >&2
  echo "  1. Depuración inalámbrica activada en el móvil (la pantalla abierta" >&2
  echo "     ayuda: algunos móviles dejan de anunciarse al cerrarla)." >&2
  echo "  2. Móvil y Mac en la misma Wi-Fi, y sin 'aislamiento de clientes'" >&2
  echo "     en el router (típico en redes de invitados)." >&2
  echo "  3. Sin VPN activa en el móvil ni en el Mac." >&2
  exit 1
fi

echo "Encontrado: $instancia"

sondear resolve "$tmp/resolve" -L "$instancia" _adb-tls-connect._tcp local

# La línea de resolución acaba en "puede alcanzarse en HOST.:PUERTO (interface N)".
destino="$(grep -o '[A-Za-z0-9_.-]*\.local\.:[0-9]*' "$tmp/resolve" | tail -1)"
host="${destino%:*}"
puerto="${destino##*:}"

if [ -z "$puerto" ]; then
  echo "He encontrado el dispositivo pero no he podido resolver su puerto." >&2
  cat "$tmp/resolve" >&2
  exit 1
fi

# Se resuelve a IPv4 a propósito. El móvil anuncia también una IPv6 de enlace
# local (fe80::...), y adb intentando esa sin identificador de ámbito falla con
# el mismo "No route to host" que se pretende evitar.
sondear getaddr "$tmp/addr" -G v4 "${host%.}"
ip="$(grep -oE '([0-9]{1,3}\.){3}[0-9]{1,3}' "$tmp/addr" | tail -1)"

if [ -z "$ip" ]; then
  echo "No he podido resolver una IPv4 para $host." >&2
  exit 1
fi

echo "Dirección: $ip:$puerto"

# El `connect` lo ejecuta el servidor adb, no este comando. Un servidor que
# lleve días vivo arrastra estado de red roto y contesta "No route to host"
# aunque el puerto sea perfectamente alcanzable, así que se arranca de cero.
if pgrep -f "adb -L tcp:5037" > /dev/null 2>&1; then
  echo "Reiniciando el servidor adb (uno viejo da falsos 'No route to host')..."
  "$ADB" kill-server
  sleep 1
fi

"$ADB" connect "$ip:$puerto"
echo
"$ADB" devices -l
