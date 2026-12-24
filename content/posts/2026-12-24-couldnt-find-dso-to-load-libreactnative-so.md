---
title: "The startup crash Google Play never reported"
date: "2026-12-24"
excerpt: "Play Console showed an ANR rate of 0. Crashlytics showed a fatal \"couldn't find DSO to load\" crash that killed my React Native app before its first frame. Here is the dump that identified the SoLoader ABI bug (upstream #54624) and the fix."
tags: ["React Native", "Android", "Crashlytics", "debugging", "app store"]
---

Play Console told me my Android vitals were clean: ANR rate 0, no crash clusters flagged. Crashlytics told me a different story: a fatal `UnsatisfiedLinkError` in production, `couldn't find DSO to load: libreactnative.so`. It killed the app inside `Application.onCreate`, before any Activity ran, before the first frame.

The event count was small. That is exactly what made it dangerous. A crash that only fires on a rare device class produces no rating damage and no vitals signal. Without Crashlytics I would have shipped it for another release cycle without knowing, and there is no telling how long it had already been running.

## What the crash report actually said

The stack was short because the process died early:

```
MainApplication.onCreate (MainApplication.kt:52)
  → loadReactNative
    → DefaultNewArchitectureEntryPoint.load
      → ReactNativeFeatureFlagsCxxInterop.<clinit>
        → SoLoader.loadLibrary("reactnative")
          → UnsatisfiedLinkError: couldn't find DSO to load: libreactnative.so
```

No app code in the frames. The native library loader could not find `libreactnative.so` on a device that had my app installed. The interesting part was not the stack. It was the SoSource dump SoLoader attaches to the exception. It contained a contradiction:

- **SoSource 0** (the extracted native libs directory, i.e. what the package manager actually installed) pointed at `.../lib/arm64`. The device got an **arm64** install.
- **SoSource 1** (`DirectApkSoSource`) queried `base.apk!/lib/x86_64`, `split_config.arm64_v8a.apk!/lib/x86_64`, `split_config.xxhdpi.apk!/lib/x86_64`. SoLoader's chosen search ABI was **x86_64**; note that even the `arm64_v8a` split was probed at its `x86_64` subdirectory, which does not exist.

The install's ABI state was internally inconsistent: an arm64 extraction on disk, an x86_64 probe in the loader. My splits are built to carry `libreactnative.so` per ABI, and the loader found it nowhere. The process died before any Activity ran.

## The root cause: SoLoader asks the CPU, not the package manager

This is upstream [facebook/react-native #54624](https://github.com/facebook/react-native/issues/54624) / [SoLoader #154](https://github.com/facebook/SoLoader/issues/154), present in SoLoader 0.12.1 as shipped with React Native 0.81 (0.81.5 in my tree).

With `extractNativeLibs=false` (the modern default: libraries stay inside the APK and are mapped directly out of it), `DirectApkSoSource` has to pick which `lib/<abi>/` directory inside each APK to search. It picks `SysUtil.getSupportedAbis()[0]`, the first entry from the CPU's hardware capability list. It never consults `applicationInfo.nativeLibraryDir`, which is the ABI the package manager actually chose and installed for this device.

On nearly all hardware those agree, so nobody notices. They disagree on hosts whose primary CPU ABI differs from the ABI Play delivered: x86_64 machines running ARM translation. Play's pre-launch test bots and cloud phones are exactly that class. Play delivers the arm64 splits to them, the extracted library dir says arm64, but `SUPPORTED_ABIS[0]` is x86_64, so every probe looks in `lib/x86_64/` and misses. My app ships an x86_64 split too, but the arm64-v8a split is what got installed on the device, so there was no rescue at any layer.

That explains the small event count. The affected population is not "Android users"; it is the slice of ARM-translation hosts that app-review pipelines and device farms run on.

## The fix: ask the package manager, and prepend what it says

Neither the RN release I track nor its SoLoader pin carried a fix, so I worked around it in `MainApplication.onCreate`, before `loadReactNative`:

```kotlin
private fun prependInstalledAbiSoSourceIfMismatched() {
    val dirName = File(applicationInfo.nativeLibraryDir).name
    val installedAbi =
        mapOf("arm" to "armeabi-v7a", "arm64" to "arm64-v8a", "x86" to "x86", "x86_64" to "x86_64")[
            dirName] ?: return
    if (SysUtil.getSupportedAbis().firstOrNull() == installedAbi) return
    SoLoader.init(this, OpenSourceMergedSoMapping)
    val apks = LinkedHashSet<String>()
    apks.add(applicationInfo.sourceDir + "!/lib/" + installedAbi)
    for (split in applicationInfo.splitSourceDirs ?: emptyArray()) {
      apks.add(split + "!/lib/" + installedAbi)
    }
    SoLoader.prependSoSource(DirectApkSoSource(apks))
}
```

What it does, in order:

1. Read the installed ABI from `nativeLibraryDir`'s directory name (`arm64` → `arm64-v8a`, and so on). Unknown layout → bail out, do nothing.
2. If the installed ABI matches `SUPPORTED_ABIS[0]`, this is a normal device: return, zero behavior change.
3. Otherwise (the broken case): init SoLoader early and prepend a `DirectApkSoSource` that searches the base APK and every split APK at `lib/<installedAbi>/`. Those are the directories the rest of the loader was never going to look at.

The no-op path matters. `SoLoader.init` is idempotent, so on the affected devices this early init takes effect and the later init in React Native's own startup becomes a no-op. On normal devices my function returns before touching anything, and React Native's init stays the first real one. Everywhere the loader already worked, behavior is unchanged.

The shape was validated in production by the team that diagnosed the root cause in the #54624 thread: no occurrences since, no regressions. I shipped the same workaround and am watching the Crashlytics signature; the release-build cold start on an x86_64 ARM-translation host is still the verification step left to run.

## Why my store metrics showed nothing

What the dashboards said while this was live:

- **ANR rate: 0.** A crash is not an ANR. The app died instantly, so there was nothing hanging to count.
- No rating signal either. A user whose launch dies before the first frame closes the app and shakes their head. Nobody leaves a one-star review that says "UnsatisfiedLinkError".
- And the count was small by construction: the affected class is rare devices, so the percentage-based thresholds that would page a human never came close to tripping.

High user churn made all of this quieter. A user who hits the crash on first launch churns out immediately: no second session to crash on, no review, no return event. The denominator kept filling with fresh installs that never hit the bug, so the crash percentage drifted down even as the bug stayed live. In the store's aggregate numbers, a launch crash plus churn reads as an engagement problem, not a crash problem.

The only tripwire that fired was Crashlytics, because it counts events, not percentages of traffic. If you ship React Native apps and rely on Play vitals alone, a crash of this shape can be invisible indefinitely. Crash-free-users rate in Crashlytics is the metric that catches this class; the store's aggregate vitals are not.

## If you are hitting this

The search terms that brought you here are probably the exception text itself. Checklist:

1. Read the SoSource dump in your Crashlytics report. If the extracted-lib dir and the `DirectApkSoSource` probes name different ABIs, you have this bug, not a missing library in your splits.
2. If every affected device is an x86_64-primary host (pre-launch bots, cloud phones), that confirms it.
3. Verify `libreactnative.so` exists in each ABI split of your released AAB. It almost certainly will, and that result is what rules out a packaging bug.
4. Apply the `prependInstalledAbiSoSourceIfMismatched` workaround above, or check the SoLoader fix (PR #155, via [#154](https://github.com/facebook/SoLoader/issues/154)) and ship it once the RN release you track picks it up.

The dump did the diagnosis for me once I stopped reading the stack and started reading the evidence attached to the exception. The store's green dashboard never said a word.
