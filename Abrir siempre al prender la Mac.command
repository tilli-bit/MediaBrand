#!/bin/zsh
# Doble clic: la app se abre sola cada vez que prendés la Mac (así no se pierde ninguna publicación).
cd "$(dirname "$0")"; DIR=$(pwd); PL=~/Library/LaunchAgents/com.programar-reels.app.plist
mkdir -p ~/Library/LaunchAgents
cat > "$PL" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.programar-reels.app</string>
  <key>ProgramArguments</key><array><string>$(command -v python3)</string><string>$DIR/app/server.py</string><string>--no-abrir</string></array>
  <key>RunAtLoad</key><true/><key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>StandardOutPath</key><string>$DIR/datos/app.log</string><key>StandardErrorPath</key><string>$DIR/datos/app.log</string>
</dict></plist>
P
mkdir -p datos; launchctl unload "$PL" 2>/dev/null; launchctl load "$PL"
osascript -e 'display dialog "Listo: la app queda corriendo en segundo plano y se abre sola al prender la Mac.\n\nPara usarla entrá a http://127.0.0.1:8765" buttons {"OK"} default button 1 with title "Programar reels"'
open http://127.0.0.1:8765
