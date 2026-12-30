# Plasma on the iPhone simulator

This experiment runs the [starter counter](../template/src/app/app.ts) with Angular Native and the
[Plasma iOS renderer](https://github.com/erkamyaman/blood-native/tree/d40cfdca297fcbf9ca1675bc4c89c8c7d48e4b05/standalone/ios).
It leaves the Expo app in place. Angular runs in Apple's JavaScriptCore. The app uses the Angular
Native engine's commit and event interface, UIKit views and the Blood flexbox engine. It bundles
neither Expo nor the React Native runtime. There is no WebView.

## Run the counter

Use an Apple silicon Mac, Xcode, a booted iPhone simulator, Blood 0.0.28 and this workspace's
pnpm dependencies. Set BLOOD_NATIVE to a Blood Native checkout at d40cfdc. The script compiles
the layout and wave libraries from that checkout. The view declarations are selected from
Modules.swift because the rest of the file expects the Blood application host.

```sh
export BLOOD_NATIVE=/path/to/blood-native
bash scripts/plasma/build.sh
xcrun simctl install booted dist/plasma/Plasma.app
xcrun simctl launch booted dev.ngnative.experiment.plasma
pnpm test:plasma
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

## Simulator measurements

On an iPhone 18 Pro simulator running iOS 27.3, the release builds produced these results.
The Expo build used the template's regular bundler. Plasma used esbuild and JavaScriptCore.
The comparison includes both the host and the bundler changes.

| Starter counter                           |   Expo | Plasma |
| ----------------------------------------- | -----: | -----: |
| Bundle files (MB)                         |  34.17 |   2.69 |
| ZIP (MB)                                  |  10.56 |   1.71 |
| Bundled JavaScript (MB)                   |   4.17 |   0.93 |
| Median app delegate to counter (ms)       | 111.93 |  94.99 |
| Median resident memory (MiB)              | 255.84 | 202.11 |
| Median tap to updated label (ms, 10 taps) |  33.20 |  16.61 |

Both counters reached ten in Maestro. Launch times ranged from 103 to 116 ms for Expo and 88 to 144 ms for Plasma.
The faster median did not hold on every launch.

## Limits

This is a single-screen benchmark. Its probe walks the view tree on display ticks and is only
suitable for measurement. The engine sends the whole tree across JavaScriptCore on each commit.
Only the starter's layout, colours, safe area and button interaction have been checked. This host
does not supply general device APIs, navigation, text input commands or the Expo reload workflow.
There is no Android host here. The normal template and published packages are unchanged.
