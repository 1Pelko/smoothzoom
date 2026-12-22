#!/bin/sh
# Installs the Smooth Zoom launcher and icon for the current user.
set -e
cd "$(dirname "$0")/.."
mkdir -p "$HOME/.local/share/applications" "$HOME/.local/share/icons/hicolor/scalable/apps"
cp launcher/smoothzoom.desktop "$HOME/.local/share/applications/smoothzoom.desktop"
cp icons/smoothzoom.svg "$HOME/.local/share/icons/hicolor/scalable/apps/smoothzoom.svg"
update-desktop-database "$HOME/.local/share/applications" 2>/dev/null || true
gtk-update-icon-cache -f -t "$HOME/.local/share/icons/hicolor" 2>/dev/null || true
echo "Launcher installed. If the icon does not change, log out and log in again."
