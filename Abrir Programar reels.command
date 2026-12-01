#!/bin/zsh
# Doble clic: abre la app (http://127.0.0.1:8765). Dejá esta ventana abierta: si la cerrás, no se publica nada.
cd "$(dirname "$0")"
PY=$(command -v python3)
if [ -z "$PY" ] || ! "$PY" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)' 2>/dev/null; then
  osascript -e 'display dialog "Falta Python 3 para abrir la app.\n\nSe va a abrir el instalador de las herramientas de Apple (incluye Python). Cuando termine, volvé a hacer doble clic en «Abrir Programar reels»." buttons {"OK"} default button 1 with title "Programar reels"'
  xcode-select --install 2>/dev/null
  exit 1
fi
exec "$PY" app/server.py "$@"
