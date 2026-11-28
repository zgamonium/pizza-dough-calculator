# Testing report

**Date:** 2026-11-26 (re-verified 2026-11-28 after the English translation)  
**Version:** 1.1.0  
**Scope:** the WebView2 desktop application (HTML/JS UI plus a WinForms shell), the
portable installer and the Inno Setup script.

---

## 1. Summary

The application is verified on three levels: logic and UI in a real browser
engine, behaviour inside the actual WebView2 shell, and installation/removal.
**25 defects and gaps** were found and fixed, including product-critical ones:
a yeast model that stuck at 2%, an incorrect yeast amount in the copied recipe,
copying that did not work inside WebView2, mangled non-ASCII text in the
installer, and shell crashes on blocked navigation.

| Check | Result |
|---|---|
| UI end-to-end tests (headless Chrome 158) | **41 / 41 passed** |
| Integration smoke test in the real WebView2 | **19 / 19 passed** |
| Formula checks (baker's percentages, 8 yeast modes) | passed, reference values are pinned in the tests |
| Install and uninstall (`install.ps1`, Windows PowerShell 5.1) | two full cycles on 2026-11-26, files match by SHA-256 (repeat once for the English build) |
| `PizzaCalculator-Setup-1.1.0.exe` build (Inno Setup 6.7.4) | built, version info correct, silent install/uninstall verified |
| Clipboard round-trip through the system clipboard | the copied recipe matches what is on screen |
| Interface languages (English + Russian, both number formats) | 4 UI checks and 3 real-shell checks pass |
| Static review and domain review | performed by independent subagents |

Screenshots: [real WebView2 shell](images/webview2.png) · [light theme](images/main-light.png) ·
[dark theme](images/dark.png) · [800 px layout](images/narrow-800.png).

The 2026-11-28 re-run covers the bilingual build: all 41 UI tests pass — 37 of
them with the `en-US` number format (`1,500 g`, `4.2 g`) and four
interface-language checks with the Russian one (`1 500 г`, `4,2 г`) — and the
real-shell smoke test passes 19/19, including switching the interface to Russian
and back inside WebView2. That test needs an interactive desktop session to
attach to the shell window.

---

## 2. What is covered

- Baker's percentages: `flour = dough × 100 / Σ%`, then water, salt, oil and
  sugar from the flour weight, plus total dough weight and weight per ball.
- Yeast model: short, medium and long fermentation; room and cold fermentation;
  slider bounds, missing fermentation, very small doses.
- Input fields: slider ↔ number sync, empty value, out-of-range value,
  fractional ball counts, comma as the decimal separator.
- Presets, settings persistence, reset, timeline, recipe copying.
- Dark theme, 800 px and 1280 px layouts, accessibility (slider names,
  `aria-pressed`, toast live region, contrast, focus rings).
- Security: CSP, virtual host, external navigation, new windows, WebView2
  profile location.
- Packaging: file set, WebView2 Runtime, install/uninstall, shortcuts, the
  "Apps & features" entry, PowerShell 5.1 encoding, the Inno Setup build and its
  silent install/uninstall.

---

## 3. Method and environment

- Windows 11 (10.0.26300), .NET Framework 4.8, WebView2 Runtime 158.0.4370.45,
  Chrome 158, Edge 158, Inno Setup 6.7.4 (downloaded from GitHub, Authenticode
  signature verified).
- E2E harness `tests/e2e.mjs`: Node.js plus the Chrome DevTools Protocol, a local
  HTTP server, state isolation through `Storage.clearDataForOrigin`, no npm
  dependencies.
- Integration harness `tests/integration-webview.mjs`: attaches to the **real**
  `PizzaCalculator.exe` through `--remote-debugging-port`, checks the DOM, takes
  a screenshot with `Page.captureScreenshot` and verifies the system clipboard.
- The installers were exercised from Windows PowerShell 5.1, the host used by the
  "Run with PowerShell" context menu entry.
- Independent code review and domain-model review were performed by separate
  subagents; their findings are consolidated below.

---

## 4. Defects found and fixed

| ID | Severity | Defect | Status |
|---|---|---|---|
| B-01 | Critical | With fermentation under 2.4 h the yeast model returned exactly 2% (a plateau), and for 48–96 h of cold fermentation it under-dosed by 2–5×, to the point where the dough would not rise. | Fixed: recalibrated model, 2.5% upper limit, 1 h minimum window, warnings. |
| B-02 | High | The copied recipe rounded yeast to "0.0 g" while the screen showed "< 0.01 g"; the equivalents lost precision too. | Fixed with a single `fmtYeast` formatter. |
| B-03 | High | Copying did not work in the real WebView2: the Clipboard API was rejected and the `execCommand` fallback as well; the user saw "Could not copy". | Fixed with a fallback that posts a message to the host and calls `Clipboard.SetText`; verified in WebView2 and against the system clipboard. |
| B-04 | High | The portable installer was saved as UTF-8 without a BOM, so PowerShell 5.1 read its non-ASCII strings as CP1251 and mangled the shortcuts and labels. | Fixed with a BOM, verified in PS 5.1; the shortcuts get the correct name. |
| B-05 | High | Installation ended with a fatal "Access denied" error and no actionable diagnostics. | Fixed: the write probe moved to `PrepareToInstall`; the setup is built and verified by install/uninstall. |
| B-06 | High | The WebView2 profile was created inside the application folder and survived uninstall, keeping cookies and history. | Fixed: the profile lives in `%LOCALAPPDATA%\PizzaCalculator\WebView2`; the old profile is removed by both uninstallers. |
| B-07 | High | A failed WebView2 initialization or a cancelled external navigation crashed the shell with `ObjectDisposedException`. | Fixed: the error is deferred until the handle exists, and `_loaded` guards against secondary navigation errors. |
| B-08 | Medium | An out-of-range number stayed in the field (999) while the recipe used 50; an empty field gave no feedback at all. | Fixed: `invalid`/`aria-invalid` highlighting, range hints, normalization on blur. |
| B-09 | Medium | A fractional ball count (2.5) produced a contradiction: "3 balls", 625 g of dough, but the copied recipe said "3 × 250 = 625". | Fixed: ball count and ball weight are integers, and the subtitle, dough weight and copied recipe agree. |
| B-10 | Medium | Timeline: the first step said "by 0.0 h", step times read as start times, and temperatures of 22.5 °C were rounded to 23 °C. | Fixed: "start"/"by X h" labels, dedicated hour and temperature formatters, tempering step added. |
| B-11 | Medium | Settings were not saved and there was no reset. | `localStorage` (debounce plus save on change) and a reset button added, covered by reload tests. |
| B-12 | Medium | On start no preset was highlighted although the values matched Neapolitan; manual edits left a stale highlight. | Fixed: the active preset is derived from the state and cleared when values diverge. |
| B-13 | Medium | Sliders had no accessible names, toggle buttons had no `aria-pressed`, and the toast was not a live region. | Fixed and covered by tests. |
| B-14 | Medium | Secondary text (`#8A8A8A`/`#7C7C7C`) failed WCAG AA on the light and dark backgrounds. | Changed to `#6B6B6B`/`#9C9C9C` (contrast ≥ 4.5:1 for small text). |
| B-15 | Medium | The virtual host `pizza.app` (a real, third-party gTLD) exposed the whole folder with CORS permission; there was no CSP and no navigation filter. | Fixed: `pizza.local`, `DenyCors`, a CSP, blocked external navigation and new windows; the integration test confirms it. |
| B-16 | Medium | The manifest declared PerMonitorV2 but WinForms was not configured for it, and sizes were taken from the primary monitor. | `PizzaCalculator.exe.config` and `trustInfo` added; not verified on real multi-DPI hardware (see limitations). |
| B-17 | Medium | A silent setup run did not install WebView2 (the message box defaulted to "No") and the exit code was not checked. | Fixed in `setup.iss` (silent auto-install, exit code check). |
| B-18 | Medium | Two installers shared one directory and had conflicting uninstallers. | Mitigated: the portable installer detects an Inno Setup installation; the setup removes `Uninstall.ps1`, the old profile and the portable uninstall entry. A "setup over portable" run is still recommended. |
| B-19 | Low | `FitToContent` only grew the window while `ResizeEnd` fought manual shrinking; a hidden or unstable WebView2 could grow it to the maximum. | Reworked: grow only on overflow, manual resize disables auto-fit, no width collapse. |
| B-20 | Low | The executable had empty metadata (0.0.0.0) and the build was not reproducible. | Added `AssemblyInfo.cs`, `build.ps1` and version 1.1.0.0; the executable is rebuilt. |
| B-21 | Low | The copied recipe contained "Olive oil — 0.0 g" and "Sugar — 0.0 g" and missed the ready time and warnings. | Fixed: zero ingredients are omitted; percentages, timing, warnings and a rounding note added. |
| B-22 | Low | WebView2 zoom was disabled. | `IsZoomControlEnabled` is enabled for accessibility. |
| B-23 | Low | The "sum %" caption was ambiguous. | Replaced with "total X% of flour". |
| B-24 | Low | A developer Edge profile with cookies and history sat in the working folder. | Removed; new profiles are created outside the application folder. |
| B-25 | Low | There was no dedicated harness and no pinned reference values for the model or the edge cases. | 41 E2E checks, an integration test, reference values and test documentation added. |

---

## 5. The yeast model rework

Before: `Q10 = 1.5`, `IDY% = 0.094 / E^1.76`, 2% cap, branch `E ≤ 0.01 → 2%`.  
After: `Q10 = 2.0`, `IDY% = 0.024 / E^1.25`, 2.5% cap, a 1 h minimum equivalent
time and explicit handling of "no fermentation".

| Mode | Before, % IDY | After, % IDY |
|---|---:|---:|
| 24 h at 20 °C | 0.040 | 0.054 |
| 24 h at 4 °C | 0.126 | 0.215 |
| 48 h at 4 °C | 0.037 | 0.090 |
| 96 h at 10 °C | 0.007 | 0.023 |
| 3 h at 24 °C | 1.18 | 0.512 |
| 4 h at 22 °C + 24 h at 4 °C | 0.075 | 0.121 |

Additionally:

- a warning when the equivalent fermentation is under 1 h and when no
  fermentation time is set at all;
- a warning when the dose is below 0.1 g (you need a 0.01 g scale or a larger
  batch);
- a warning for a "warm fridge" of 8 °C or more;
- the UI shows `IDY % of flour` and the equivalent hours at 22 °C, so the
  calculation can be checked by hand;
- the copied recipe includes percentages, ready time, warnings and a rounding
  note.

The calibration follows published practice (AVPN, Ooni, King Arthur, PizzaBlab,
Tom Lehmann's tables). A final sign-off by a baker is recommended before release.

---

## 6. Formula checks and reference values

Verified on 6 sets (1×250, 6×250, 20×280, 4×350, 2×300 and the extremes
85% / 3.5% / 6% / 4%): the ingredient sum equals the dough weight within output
rounding, with no systematic bias.

E2E reference points (tolerance 0.003–0.02 percentage points):

| Mode | Expected |
|---|---|
| 24 h at 20 °C | 0.054% |
| 24 h at 4 °C | 0.215% |
| 48 h at 4 °C | 0.090% |
| 96 h at 10 °C | 0.023% |
| 3 h at 24 °C | 0.512% |
| 4 h + 24 h cold | 0.121% |

For one 250 g ball (Neapolitan preset) the yeast is **0.18 g IDY** (previously
0.11 g), equivalent to 0.55 g fresh or 0.23 g active dry yeast.

---

## 7. How to reproduce

```powershell
# 1. UI end-to-end tests (41 tests, Chrome/Edge, no npm)
node tests/e2e.mjs

# 2. The real WebView2 shell
$env:PIZZA_DATA_DIR = "$PWD\tests\appdata"
$env:PIZZA_LOG_PATH  = "$PWD\tests\startup.log"
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=9334"
Start-Process .\app\PizzaCalculator.exe
Start-Sleep 6
node tests\integration-webview.mjs

# 3. Portable install/uninstall
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -NoLaunch
powershell -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Programs\PizzaCalculator\Uninstall.ps1"

# 4. Build the setup (requires Inno Setup 6.7+)
powershell -NoProfile -ExecutionPolicy Bypass -File .\installer\build-setup.ps1

# 5. Silent install/uninstall of the built setup
.\PizzaCalculator-Setup-1.1.0.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP-
& "$env:LOCALAPPDATA\Programs\PizzaCalculator\unins000.exe" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART
```

Details: [tests/README.md](../tests/README.md).

---

## 8. Files changed

| File | Changes |
|---|---|
| `app/index.html` | Yeast model, validation, persistence and reset, new recipe copy, warnings, timeline, accessibility, contrast, CSP, copying through the host bridge. |
| `app/Program.cs` | WebView2 profile in LocalAppData, navigation and new-window blocking, `DenyCors`, zoom, resilient error handling, auto-fit, logging through `PIZZA_LOG_PATH`. |
| `app/app.config`, `app/app.manifest` | PerMonitorV2, `trustInfo/asInvoker`, version 1.1.0. |
| `app/AssemblyInfo.cs`, `app/build.ps1` | Version metadata and a reproducible `csc` build. |
| `app/PizzaCalculator.exe` | Rebuilt: FileVersion 1.1.0.0. |
| `install.ps1` | UTF-8 BOM, WebView2 bootstrapping, OneDrive-friendly paths, "Apps & features" entry, working uninstaller, detection of an Inno Setup installation. |
| `installer/setup.iss` | Version 1.1.0, config file, `[InstallDelete]`/`[UninstallDelete]`, write probe in `PrepareToInstall`, silent WebView2 install, `SetupLogging`. |
| `installer/build-setup.ps1` | Builds the setup when Inno Setup 6.7+ is present. |
| `tests/*` | E2E and integration tests, reference values, screenshots. |

---

## 9. Limitations and residual risks

1. **The setup was built and verified, but not yet on a clean VM.** Silent
   install and uninstall passed, though inside the agent sandbox they required
   elevation because writing shortcuts and registry values is blocked there. On
   a normal machine the setup keeps `PrivilegesRequired=lowest`; a final run
   without administrator rights on clean Windows 10/11 is still needed.
2. **No code signing.** SmartScreen and antivirus products may warn; signing is
   a release-process task.
3. **Multi-DPI is not verified on hardware.** PerMonitorV2 is configured, but
   testing ran at 100% scaling. Verification at 150%/200% and when moving the
   window between monitors is still needed.
4. **32-bit Windows** was not tested; `setup.iss` keeps
   `ArchitecturesAllowed=x64compatible`.
5. **Native shell:** window-level scenarios were checked through CDP against the
   real WebView2 and through startup logs; an automated click on a system window
   is not available in this environment. Visual checks relied on the screenshot
   and the `NavigationCompleted`/`FitToContent` log lines.
6. **The yeast model** is an engineering calibration, not a certified
   technological method; a baker's sign-off is required.
7. **Installer overlap** is handled in the sources (the portable installer
   detects an Inno Setup installation; the setup removes `Uninstall.ps1` and the
   portable uninstall entry), but "setup over portable" still deserves its own
   run.
8. **The default WebView2 profile** (`%LOCALAPPDATA%\PizzaCalculator\WebView2`)
   was not created in the agent session because of write restrictions; the path
   logic was verified with a test `PIZZA_DATA_DIR`. A normal user run uses the
   standard path.

---

## 10. Pre-release checklist

1. Run the built setup on clean Windows 10/11 **without administrator rights**,
   including the cases without WebView2 and without internet (offline), then
   uninstall it.
2. Sign `PizzaCalculator.exe` and `PizzaCalculator-Setup-<version>.exe`.
3. Run `node tests/e2e.mjs` and the integration test against the release build;
   attach `tests/last-run.json` and `tests/webview2-smoke.json`.
4. Check 150%/200% DPI and a second monitor; adjust `FitToContent` if needed.
5. Get a baking sign-off for the yeast constants (Q10 = 2, A = 0.024,
   p = 1.25, 2.5% cap).
