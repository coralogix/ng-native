---
title: Benchmarks
summary: How fast Angular Native is at the everyday work of an app, against React Native on phones and SwiftUI on macOS.
---

# Benchmarks

The same list app was built in Angular Native, React Native, SwiftUI, Flutter, Electron and Tauri,
and each was timed doing the same work. On each platform, Angular Native is compared with the
toolkit most apps there are built with: React Native on iOS and Android, and SwiftUI on macOS.

## At a glance

- **Editing a list is fast.** Selecting a row is 20% faster than React Native on a Pixel 9a, and
  32% faster than SwiftUI on macOS. On the iOS simulator, swapping two rows is 16x faster than
  React Native.
- **Starting up is fast.** On macOS, Angular Native shows its first screen in 146 ms, the first of
  five toolkits. On a Pixel 9a it starts 12% sooner than React Native.
- **Building a whole list at once is slower.** Creating, replacing, appending or clearing 1,000
  rows takes 25 to 32% longer than React Native on a Pixel 9a.
- **Apps are bigger.** An app carries a JavaScript engine: 40.3 MB on macOS, where a SwiftUI app
  is 0.2 MB.

## What each test stands for

Each test runs on a list of 1,000 rows, and lower is better. In the tables below, the faster or
smaller result in each row is in bold, and both are when they are within 2% of each other.

| Test                   | In an app                                         |
| ---------------------- | ------------------------------------------------- |
| Select a row           | A tap that highlights one item                    |
| Update every tenth row | New data for part of a list, such as fresh prices |
| Swap two rows          | Reordering                                        |
| Remove a row           | Deleting an item                                  |
| Create 1,000 rows      | Opening a screen and showing its data             |
| Replace 1,000 rows     | Refreshing a screen                               |
| Append 1,000 rows      | Loading more at the end of a list                 |
| Clear the list         | Emptying a list                                   |
| Launch to first frame  | Opening the app                                   |

The first four change a few rows of a list that is already on screen. The next four build or empty
the whole list.

## On iOS

On the iOS simulator, Angular Native is level with React Native at selecting a row and within 5% at
updating rows, and several times faster at swapping, removing and clearing them. It is slower at
creating and appending rows.

### Editing a list

| Test                   | Angular Native | React Native | Angular Native is |
| ---------------------- | -------------- | ------------ | ----------------- |
| Select a row           | **33.42 ms**   | **33.41 ms** | level             |
| Update every tenth row | 47.61 ms       | **45.33 ms** | 5% slower         |
| Swap two rows          | **35.27 ms**   | 564.46 ms    | 16x faster        |
| Remove a row           | **43.59 ms**   | 142.13 ms    | 3.3x faster       |

### Building a whole list

| Test               | Angular Native | React Native  | Angular Native is |
| ------------------ | -------------- | ------------- | ----------------- |
| Create 1,000 rows  | 394.92 ms      | **240.97 ms** | 64% slower        |
| Replace 1,000 rows | **433.67 ms**  | 655.95 ms     | 34% faster        |
| Append 1,000 rows  | 424.97 ms      | **285.36 ms** | 49% slower        |
| Clear the list     | **51.81 ms**   | 429.17 ms     | 8.3x faster       |

### Launch, memory and size

| Measure                | Angular Native | React Native | Angular Native is |
| ---------------------- | -------------- | ------------ | ----------------- |
| Launch to first frame  | **1,663 ms**   | **1,672 ms** | level             |
| Idle memory            | 27.3 MB        | **20.4 MB**  | 34% more          |
| Memory with 1,000 rows | 111.5 MB       | **104.4 MB** | 7% more           |
| App size               | 31.1 MB        | **28.8 MB**  | 8% bigger         |

Launch times on the simulator include `simctl`, so they are only worth comparing with each other.

## On Android

On a Pixel 9a, Angular Native starts sooner than React Native, and is faster at selecting,
updating and removing rows. It is 25 to 32% slower when the whole list is built or cleared.

### Editing a list

| Test                   | Angular Native | React Native  | Angular Native is |
| ---------------------- | -------------- | ------------- | ----------------- |
| Select a row           | **99.49 ms**   | 124.80 ms     | 20% faster        |
| Update every tenth row | **334.52 ms**  | 375.78 ms     | 11% faster        |
| Swap two rows          | 618.10 ms      | **558.26 ms** | 11% slower        |
| Remove a row           | **329.95 ms**  | 356.66 ms     | 7% faster         |

### Building a whole list

| Test               | Angular Native | React Native    | Angular Native is |
| ------------------ | -------------- | --------------- | ----------------- |
| Create 1,000 rows  | 1,534.54 ms    | **1,223.96 ms** | 25% slower        |
| Replace 1,000 rows | 1,777.01 ms    | **1,409.41 ms** | 26% slower        |
| Append 1,000 rows  | 2,166.88 ms    | **1,652.41 ms** | 31% slower        |
| Clear the list     | 133.64 ms      | **100.91 ms**   | 32% slower        |

### Launch, memory and size

| Measure                    | Angular Native | React Native | Angular Native is |
| -------------------------- | -------------- | ------------ | ----------------- |
| Launch to first frame      | **297 ms**     | 338 ms       | 12% faster        |
| First launch after install | **284 ms**     | 368 ms       | 23% faster        |
| Idle memory                | 121.8 MB       | **111.8 MB** | 9% more           |
| Memory with 1,000 rows     | **216.6 MB**   | 232.8 MB     | 7% less           |
| App size                   | 23.3 MB        | **21.3 MB**  | 9% bigger         |

Memory is total PSS. The phone slows as it heats, so these two columns are only worth comparing
with each other.

## On macOS

On macOS, Angular Native starts first of five toolkits and idles in one process. Against SwiftUI it
is faster at selecting and updating rows, and slower at building, clearing and removing them.

### Editing a list

| Test                   | Angular Native | SwiftUI      | Angular Native is |
| ---------------------- | -------------- | ------------ | ----------------- |
| Select a row           | **9.13 ms**    | 13.39 ms     | 32% faster        |
| Update every tenth row | **20.32 ms**   | 24.16 ms     | 16% faster        |
| Swap two rows          | 20.96 ms       | **17.74 ms** | 18% slower        |
| Remove a row           | 72.89 ms       | **30.41 ms** | 2.4x slower       |

### Building a whole list

| Test               | Angular Native | SwiftUI       | Angular Native is |
| ------------------ | -------------- | ------------- | ----------------- |
| Create 1,000 rows  | 295.52 ms      | **247.94 ms** | 19% slower        |
| Replace 1,000 rows | 398.77 ms      | **293.65 ms** | 36% slower        |
| Append 1,000 rows  | 322.25 ms      | **218.64 ms** | 47% slower        |
| Clear the list     | 100.87 ms      | **48.60 ms**  | 2.1x slower       |

With [#2109](https://github.com/coralogix/ng-native/pull/2109), clearing the list takes about 62 ms
and removing a row 17 ms.

### Launch, memory and size, against all five

| Measure               | Angular Native | SwiftUI     | Flutter | Tauri   | Electron |
| --------------------- | -------------- | ----------- | ------- | ------- | -------- |
| Launch to first frame | **146 ms**     | 173 ms      | 155 ms  | 331 ms  | 315 ms   |
| Idle memory           | 32.1 MB        | **24.8 MB** | 67.0 MB | 80.7 MB | 92.9 MB  |
| Processes             | **1**          | **1**       | **1**   | 5       | 4        |
| App size              | 40.3 MB        | **0.2 MB**  | 37.5 MB | 3.9 MB  | 251.1 MB |

Electron and Tauri are faster than every native toolkit at the list tests, because they update a
web page rather than native views.

## How it was measured

Each app is a release build, run one at a time with the same script. Each number is the median of
eight runs after two warm-ups, or of five launches. The list tests come from
[js-framework-benchmark](https://github.com/krausest/js-framework-benchmark).

macOS and the iOS simulator ran on an Apple M4 Pro with macOS 26.6.2, and Android on a Pixel 9a
with Android 17, between 1 and 7 December 2026. Flutter is compared on macOS only, because it
cannot build a release app for the iOS simulator. Tauri's times are whole milliseconds.

The iOS and Android benchmark apps are in
[`examples/canary/src/bench`](https://github.com/coralogix/ng-native/tree/main/examples/canary/src/bench).
