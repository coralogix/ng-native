#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
root="$PWD"
dest="$root/dist/expobase"
mkdir -p "$root/dist"
mkdir "$dest"
cp -R template/{src,assets,metro.config.js,tsconfig.json,package.json,app.json} "$dest/"
cd "$dest"
ln -s ../../template/node_modules node_modules
node -e 'const app = require("./app.json"); app.expo.ios.bundleIdentifier = "dev.ngnative.experiment.expo"; require("node:fs").writeFileSync("app.json", JSON.stringify(app))'
export CI=1 EXPO_NO_TELEMETRY=1
node_modules/.bin/expo prebuild --platform ios --no-install
cd ios
pod install
grep -q 'let delegate = ReactNativeDelegate()' myapp/AppDelegate.swift
sed -i '' '/let delegate = ReactNativeDelegate()/i\
    CounterProbe.shared.startMeasuring()
' myapp/AppDelegate.swift
printf '\n' >> myapp/AppDelegate.swift
cat "$root/scripts/plasma/Probe.swift" >> myapp/AppDelegate.swift
/usr/bin/time -lp xcodebuild -workspace myapp.xcworkspace -scheme myapp -configuration Release \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath "$root/dist/expo-derived" \
  -jobs 5 ARCHS=arm64 ONLY_ACTIVE_ARCH=YES CODE_SIGNING_ALLOWED=NO build
codesign --force --deep --sign - "$root/dist/expo-derived/Build/Products/Release-iphonesimulator/myapp.app"
