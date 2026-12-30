#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
expo="${EXPO_APP:-dist/expo-derived/Build/Products/Release-iphonesimulator/myapp.app}"
plasma=dist/plasma/Plasma.app
cp "$expo"/{Assets.car,AppIcon*.png} "$plasma/"
codesign -fs - "$plasma"
python3 scripts/plasma/measure.py "${1:?Provide a booted simulator UDID}" "$expo" "$plasma"
