#!/bin/sh
# Adds ChronicleDesk to the app menu. It starts in a terminal window, which is its control panel.
set -e
here=$(cd "$(dirname "$0")" && pwd)
dir="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
mkdir -p "$dir"
cat > "$dir/chronicledesk.desktop" <<ENTRY
[Desktop Entry]
Type=Application
Name=ChronicleDesk
Comment=Chronicle desk for tabletop roleplaying
Exec="$here/ChronicleDesk"
Path=$here
Terminal=true
Categories=Game;RolePlaying;
ENTRY
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$dir" 2>/dev/null || true
echo "Added ChronicleDesk to your app menu ($dir/chronicledesk.desktop)."
