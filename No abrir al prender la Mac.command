#!/bin/zsh
# Doble clic: deja de abrir la app sola al prender la Mac.
PL=~/Library/LaunchAgents/com.programar-reels.app.plist
launchctl unload "$PL" 2>/dev/null; rm -f "$PL"
osascript -e 'display dialog "Listo: la app ya no se abre sola. Para usarla, doble clic en «Abrir Programar reels»." buttons {"OK"} default button 1 with title "Programar reels"'
