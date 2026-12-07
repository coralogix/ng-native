# Results

The latest run of the suite in [WORKLOAD.md](WORKLOAD.md), produced by `harness/report.mjs`. macOS:
[`results/macos-2026-12-07T11-49-37.json`](results/macos-2026-12-07T11-49-37.json), a full run
with `main` as of 2026-12-07, with Flutter run again on its own
([`results/macos-2026-12-07T11-51-52.json`](results/macos-2026-12-07T11-51-52.json)) after an idle
reading of 198.5 MB that did not repeat, and Tauri, which did not reach the harness that day, from
[`results/macos-2026-12-01.json`](results/macos-2026-12-01.json). iOS:
[`results/ios-2026-12-04T17-09-59.json`](results/ios-2026-12-04T17-09-59.json), SwiftUI, ng-native
and React Native in one run with `main` as of 2026-12-04, and Flutter from
[`results/ios-2026-12-01.json`](results/ios-2026-12-01.json). Android:
[`results/android-2026-12-04.json`](results/android-2026-12-04.json), on a Pixel 9a, with `main`
as of 2026-12-04. Release builds, the screen unlocked, App Nap off, one app at a time. [FINDINGS.md](FINDINGS.md) says
what the numbers mean for ng-native.

Read with these in mind:

- **Flutter on the iOS simulator is a debug (JIT) build.** Flutter does not build release for a
  simulator, so its iOS column is not comparable; its macOS column is a release build.
- **iOS launch times include `simctl launch`**, about 1.8 s for every app, so they compare the apps
  with each other and nothing else.
- **ng-native and React Native wait for the main thread** before an operation counts as done (a
  round trip through `AppState`): both commit on the JavaScript thread and mount afterwards. The web
  views count from the paint, Flutter from the end of its frame, SwiftUI from the display link.
- **Android is a phone, not a simulator,** and slows as it heats: the same app's times moved by up
  to 40% between runs on one day. Compare the two Android apps within one run, and Android with
  nothing else.
- **Android launch times include `am start`**, run in the same `adb shell` as the clock reading,
  and its memory is `TOTAL PSS` from `dumpsys meminfo`, not `phys_footprint`.
- **Tauri's times are whole milliseconds:** WKWebView rounds `performance.now()`.
- **Memory is the whole process family:** Electron's helpers and WebKit's WebContent, GPU and
  Networking processes count against the app that started them.
- **macOS apps get the environment a launch from the Finder gives them:** the harness runs each
  executable directly, so it applies the app's own `LSEnvironment` and leaves out allocator
  settings from the shell it runs in. The 2026-12-01 Tauri run had `MallocNanoZone=0` from the
  shell.

## macOS

Apple M4 Pro, 48 GB, macOS 26.6.2. 2026-12-01 and 2026-12-07. 5 timed launches after a warm-up, 8 timed iterations of each operation after two warm-ups; medians. Lower is better; the best in each row is bold.

### Size, launch and idle

|                                 | SwiftUI (native baseline) | ng-native |  Flutter | Tauri | Electron |
| ------------------------------- | ------------------------: | --------: | -------: | ----: | -------: |
| App size (MB)                   |                   **0.2** |      40.3 |     37.5 |   3.9 |    251.1 |
| Download, zipped (MB)           |                   **0.1** |      13.8 |     15.4 |   1.6 |    113.7 |
| Launch to first frame (ms)      |                       173 |   **146** |      155 |   331 |      315 |
| First launch after install (ms) |                   **557** |       728 |      744 |   878 |     2400 |
| Idle memory (MB)                |                  **24.8** |      32.1 |     67.0 |  80.7 |     92.9 |
| Processes                       |                     **1** |     **1** |    **1** |     5 |        4 |
| Idle CPU (%)                    |                      0.01 |      0.02 | **0.01** |  0.29 |     0.06 |
| Idle wakeups (/s)               |                   **0.6** |       0.7 |      0.8 |   9.8 |      5.5 |

### Memory under load (MB)

|                                  | SwiftUI (native baseline) | ng-native | Flutter |     Tauri | Electron |
| -------------------------------- | ------------------------: | --------: | ------: | --------: | -------: |
| 1,000 rows                       |                     111.0 |     118.1 |   123.4 | **106.1** |    121.7 |
| 10,000 rows                      |                     896.9 |     778.8 |   806.7 | **196.5** |    227.5 |
| Cleared again                    |                     228.7 |     151.2 |   528.9 | **135.6** |    227.8 |
| Empty again after the operations |                     499.2 |     215.8 |   299.6 | **207.8** |    413.2 |

### Operations (ms, median)

|              | SwiftUI (native baseline) | ng-native | Flutter |  Tauri |  Electron |
| ------------ | ------------------------: | --------: | ------: | -----: | --------: |
| `create1k`   |                    247.94 |    295.52 |   65.48 |  28.00 | **10.00** |
| `replace1k`  |                    293.65 |    398.77 |   63.17 |  19.00 | **13.02** |
| `update10th` |                     24.16 |     20.32 |   25.08 |   6.00 |  **1.69** |
| `select`     |                     13.39 |      9.13 |   22.30 |   1.00 |  **0.77** |
| `swap`       |                     17.74 |     20.96 |   23.53 |   6.00 |  **1.19** |
| `remove`     |                     30.41 |     72.89 |   13.46 |   6.00 |  **2.12** |
| `create10k`  |                   2308.12 |   3099.28 |  508.64 | 898.00 | **87.75** |
| `append1k`   |                    218.64 |    322.25 |   66.78 |  29.50 |  **9.07** |
| `clear`      |                     48.60 |    100.87 |   13.70 |   2.00 |  **1.19** |

### Relative to the native baseline

|                                | SwiftUI (native baseline) | ng-native | Flutter | Tauri | Electron |
| ------------------------------ | ------------------------: | --------: | ------: | ----: | -------: |
| Operations, geometric mean (x) |                      1.00 |      1.30 |    0.47 |  0.14 | **0.05** |
| Idle memory (x)                |                  **1.00** |      1.29 |    2.70 |  3.25 |     3.74 |
| Launch (x)                     |                      1.00 |  **0.84** |    0.89 |  1.91 |     1.82 |
| App size (x)                   |                   **1.0** |     191.8 |   178.6 |  18.4 |   1195.6 |

<details><summary>Idle memory by process</summary>

- **SwiftUI (native baseline)**: Bench 24.8
- **ng-native**: Benchmark 32.1
- **Flutter**: bench 67.0
- **Tauri**: tauri-bench 30.2, com.apple.audio.SandboxHelper 5.2, com.apple.WebKit.WebContent 22.7, com.apple.WebKit.Networking 7.0, com.apple.WebKit.GPU 15.7
- **Electron**: ElectronBench 44.9, ElectronBench Helper (Renderer) 20.5, ElectronBench Helper 7.1, ElectronBench Helper 20.4

</details>

## iOS simulator

Apple M4 Pro, 48 GB, macOS 26.6.2. 2026-12-01 and 2026-12-04. 5 timed launches after a warm-up, 8 timed iterations of each operation after two warm-ups; medians. Lower is better; the best in each row is bold.

### Size, launch and idle

|                                 | SwiftUI (native baseline) | ng-native | React Native | Flutter |
| ------------------------------- | ------------------------: | --------: | -----------: | ------: |
| App size (MB)                   |                   **0.2** |      31.1 |         28.8 |   167.7 |
| Download, zipped (MB)           |                   **0.1** |       8.8 |          7.7 |    52.4 |
| Launch to first frame (ms)      |                   **473** |      1663 |         1672 |    2270 |
| First launch after install (ms) |                   **502** |      1746 |         1729 |    2359 |
| Idle memory (MB)                |                  **16.7** |      27.3 |         20.4 |   159.1 |
| Processes                       |                     **1** |     **1** |        **1** |   **1** |
| Idle CPU (%)                    |                  **0.02** |  **0.02** |     **0.02** |    2.44 |
| Idle wakeups (/s)               |                   **1.1** |   **1.1** |          1.2 |    24.3 |

### Memory under load (MB)

|                                  | SwiftUI (native baseline) | ng-native | React Native | Flutter |
| -------------------------------- | ------------------------: | --------: | -----------: | ------: |
| 1,000 rows                       |                 **103.6** |     111.5 |        104.4 |   225.7 |
| 10,000 rows                      |                     963.4 |     885.2 |    **843.8** |   861.0 |
| Cleared again                    |                  **36.3** |     212.6 |        363.6 |   289.3 |
| Empty again after the operations |                  **36.0** |     190.5 |        122.1 |   203.9 |

### Operations (ms, median)

|              | SwiftUI (native baseline) | ng-native | React Native |   Flutter |
| ------------ | ------------------------: | --------: | -----------: | --------: |
| `create1k`   |                **139.43** |    394.92 |       240.97 |    167.90 |
| `replace1k`  |                **213.86** |    433.67 |       655.95 |    329.12 |
| `update10th` |                 **31.12** |     47.61 |        45.33 |     96.73 |
| `select`     |                 **13.47** |     33.42 |        33.41 |     36.22 |
| `swap`       |                 **15.34** |     35.27 |       564.46 |     95.03 |
| `remove`     |                 **30.61** |     43.59 |       142.13 |    122.62 |
| `create10k`  |               **1390.81** |   3942.10 |      2573.13 |   7324.51 |
| `append1k`   |                **148.20** |    424.97 |       285.36 |    361.99 |
| `clear`      |                     48.53 |     51.81 |       429.17 | **25.82** |

### Relative to the native baseline

|                                | SwiftUI (native baseline) | ng-native | React Native | Flutter |
| ------------------------------ | ------------------------: | --------: | -----------: | ------: |
| Operations, geometric mean (x) |                  **1.00** |      2.04 |         3.61 |    2.40 |
| Idle memory (x)                |                  **1.00** |      1.63 |         1.22 |    9.54 |
| Launch (x)                     |                  **1.00** |      3.52 |         3.54 |    4.80 |
| App size (x)                   |                   **1.0** |     163.5 |        151.5 |   882.4 |

<details><summary>Idle memory by process</summary>

- **SwiftUI (native baseline)**: Bench 16.7
- **ng-native**: Benchmark 27.3
- **React Native**: Benchmark 20.4
- **Flutter**: Runner 159.1

</details>

## Android

Pixel 9a (Google Tensor G4), Android 17. 2026-12-04. 5 timed launches after a warm-up, 8 timed iterations of each operation after two warm-ups; medians. Lower is better; the best in each row is bold.

### Size, launch and idle

|                                 | ng-native | React Native |
| ------------------------------- | --------: | -----------: |
| App size (MB)                   |      23.3 |     **21.3** |
| Download, zipped (MB)           |      23.3 |     **21.3** |
| Launch to first frame (ms)      |   **297** |          338 |
| First launch after install (ms) |   **284** |          368 |
| Idle memory (MB)                |     121.8 |    **111.8** |
| Processes                       |     **1** |        **1** |
| Idle CPU (%)                    |  **3.20** |     **3.20** |
| Idle wakeups (/s)               |         - |            - |

### Memory under load (MB)

|                                  | ng-native | React Native |
| -------------------------------- | --------: | -----------: |
| 1,000 rows                       | **216.6** |        232.8 |
| 10,000 rows                      |    1011.6 |    **987.1** |
| Cleared again                    | **806.9** |        926.0 |
| Empty again after the operations | **509.2** |        594.7 |

### Operations (ms, median)

|              |  ng-native | React Native |
| ------------ | ---------: | -----------: |
| `create1k`   |    1534.54 |  **1223.96** |
| `replace1k`  |    1777.01 |  **1409.41** |
| `update10th` | **334.52** |       375.78 |
| `select`     |  **99.49** |       124.80 |
| `swap`       |     618.10 |   **558.26** |
| `remove`     | **329.95** |       356.66 |
| `create10k`  |   29615.38 | **27342.72** |
| `append1k`   |    2166.88 |  **1652.41** |
| `clear`      |     133.64 |   **100.91** |

<details><summary>Idle memory by process</summary>

- **ng-native**: dev.ngnative.bench 121.8
- **React Native**: dev.ngnative.bench 111.8

</details>
