#!/bin/bash
# Double-click to start ChronicleDesk on macOS. Terminal stays open as the control window; close it to quit.
cd "$(dirname "$0")" || exit 1
# The build is not signed by Apple. Clear the download quarantine so macOS lets the app start.
xattr -dr com.apple.quarantine . 2>/dev/null
exec ./ChronicleDesk "$@"
