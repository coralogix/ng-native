# Plasma on the iPhone simulator

This experiment runs the [starter counter](../template/src/app/app.ts) with Angular Native and the
[Plasma iOS renderer](https://github.com/erkamyaman/blood-native/tree/de33a32c107bd8bdddcf634cef0750146446350d/standalone/ios).
It leaves the Expo app in place. Angular runs in Apple's JavaScriptCore. The app uses the Angular
Native engine's commit and event interface, UIKit views and the Blood flexbox engine. It bundles
neither Expo nor the React Native runtime. There is no WebView.

## Run the counter

Use an Apple silicon Mac, Xcode, a booted iPhone simulator, Blood 0.0.27 and this workspace's
pnpm dependencies. Set BLOOD_NATIVE to a Blood Native checkout at de33a32. The script compiles
the layout and wave libraries from that checkout. The view declarations are selected from
Modules.swift because the rest of the file expects the Blood application host.

```sh
export BLOOD_NATIVE=/path/to/blood-native
bash scripts/plasma/build.sh
xcrun simctl install booted dist/plasma/Plasma.app
xcrun simctl launch booted dev.ngnative.experiment.plasma
node --test scripts/plasma/manager.test.mjs
```

## Compare the same app

The comparison needs CocoaPods, Maestro and a fresh dist/expobase directory. Use a test simulator.
The scripts install two experiment apps, terminate and relaunch them, and write measurements to
their data directories. The last command leaves the counter at ten and saves screenshots in dist.

```sh
bash scripts/plasma/baseline.sh
bash scripts/plasma/compare.sh "$UDID" > dist/results.json
bash scripts/plasma/taps.sh "$UDID"
```

The Expo baseline is a copy of the template. Both builds use the same counter component, icon
assets and Swift display-link probe. After a warmup, six launches per app alternate order.
Launch time starts inside the app delegate and ends when the probe sees the counter's accessibility
label on a view with width. This excludes earlier process startup. Resident memory is sampled
with ps two seconds later and can include shared pages. The tap measurement runs from the end of
a touch to a display-link callback observing the new label, so it is quantized to frames.
The ZIP uses deflate level 9. Simulator sizes cannot predict App Store downloads.

## Limits

This is a single-screen benchmark. Its probe walks the view tree on display ticks and is only
suitable for measurement. The engine sends the whole tree across JavaScriptCore on each commit.
Only the starter's layout, colours, safe area and button interaction have been checked. This host
does not supply general device APIs, navigation, text input commands or the Expo reload workflow.
There is no Android host here. The normal template and published packages are unchanged.
