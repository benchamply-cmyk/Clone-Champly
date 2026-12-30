#!/usr/bin/env bash
# Fabrique l'app qui lit le Calendrier, avec les seuls outils livrés avec macOS. Usage : compiler-agenda.sh <destination.app>
set -euo pipefail
ici="$(cd "$(dirname "$0")" && pwd)"
app="$1"
empreinte=$(cat "$ici/agenda.js" "$ici/compiler-agenda.sh" | shasum -a 256 | cut -d' ' -f1)
# Une app refabriquée doit être autorisée à nouveau : on ne le fait que si elle a changé.
[[ "$(cat "$app/Contents/Resources/empreinte.txt" 2>/dev/null || true)" == "$empreinte" ]] && exit 0

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
neuve="$tmp/agenda.app"
/usr/bin/osacompile -l JavaScript -o "$neuve" "$ici/agenda.js"
info="$neuve/Contents/Info.plist"
regler() { /usr/bin/plutil -replace "$1" "$2" "$3" "$info"; }
regler CFBundleIdentifier -string fr.champly.benleclone.agenda
regler CFBundleName -string "Agenda Ben Le Clone"
regler CFBundleDisplayName -string "Agenda Ben Le Clone"
regler LSUIElement -bool true
raison="Pour montrer tes rendez-vous et en tenir compte dans ton planning. Ben Le Clone ne lit que les calendriers que tu choisis et ne les modifie jamais."
regler NSCalendarsFullAccessUsageDescription -string "$raison"
regler NSCalendarsUsageDescription -string "$raison"
# macOS ajoute d'office des demandes d'accès (contacts, micro, photos…) qui ne servent pas ici.
for cle in NSAppleMusicUsageDescription NSCameraUsageDescription NSContactsUsageDescription NSHomeKitUsageDescription NSMicrophoneUsageDescription NSPhotoLibraryUsageDescription NSRemindersUsageDescription NSSiriUsageDescription NSSystemAdministrationUsageDescription; do
  /usr/bin/plutil -remove "$cle" "$info" 2>/dev/null || true
done
echo "$empreinte" > "$neuve/Contents/Resources/empreinte.txt"
/usr/bin/codesign --force --sign - "$neuve"
rm -rf "$app"
mv "$neuve" "$app"
