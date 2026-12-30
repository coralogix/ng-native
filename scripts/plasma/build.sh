#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
base="$(cd "${BLOOD_NATIVE:?Set BLOOD_NATIVE to the Blood Native checkout}" && pwd)/standalone"
out="$PWD/dist/plasma"
app="$out/Plasma.app"
mkdir -p "$out" "$app"
sdk=$(xcrun --sdk iphonesimulator --show-sdk-path)
target=arm64-apple-ios17.4-simulator
cp -R "$base/layout" "$out/"
(cd "$out/layout" && blood build layout --release --rt-prefix bnl --emit staticlib --target ios-sim-arm64 -o "$out/layout.a")
mkdir -p "$out/wave/src"
cp "$base/host/wave.blood" "$out/wave/src/"
cp "$base/layout/workspace.blood" "$out/wave/"
echo 'Package { name: "bn_host", ffi: Ffi { symbols: ["bn_wave"] } }' >"$out/wave/src/package.blood"
(cd "$out/wave" && blood build bn_host --release --emit staticlib --target ios-sim-arm64 -o "$out/wave.a")
xcrun --sdk iphonesimulator clang -target "$target" -isysroot "$sdk" -O2 -c "$base/layout/adapter.c" -o "$out/adapter.o"
ios="$base/ios"
sed -n '1,2p; /^typealias NativeEvent/,$p' "$ios/Modules.swift" >"$out/Views.swift"
grep -q '^final class FilmView' "$out/Views.swift"
xcrun --sdk iphonesimulator swiftc -O -whole-module-optimization -sdk "$sdk" -target "$target" -module-name Plasma -I "$base/layout" -I "$base/../packages/blood-native/ios" -import-objc-header "$ios/Bridge.h" "$ios"/{Renderer,LiquidView,VectorView}.swift "$out/Views.swift" scripts/plasma/{Host,Probe}.swift "$out/adapter.o" "$out/layout.a" "$out/wave.a" -Xlinker -dead_strip -o "$app/Plasma"
cp scripts/plasma/Info.plist "$app/"
node scripts/plasma/bundle.mjs "$app/main.js"
codesign -fs - "$app"
