<div align="center">

# 🍕 Pizza Dough Calculator

**English** · [Русский](README.ru.md)

**A tiny Windows desktop app that turns "I want six 250 g dough balls" into exact baker's-percentage weights — and picks the right yeast dose for your fermentation time and temperature.**

[![License](https://img.shields.io/badge/license-MIT-2ea44f)](LICENSE)
[![.NET Framework](https://img.shields.io/badge/.NET%20Framework-4.8-512BD4?logo=dotnet&logoColor=white)](https://dotnet.microsoft.com/)
[![C#](https://img.shields.io/badge/C%23-WinForms-239120?logo=csharp&logoColor=white)](app/Program.cs)
[![WebView2](https://img.shields.io/badge/WebView2-Runtime-0078D4?logo=microsoftedge&logoColor=white)](https://developer.microsoft.com/microsoft-edge/webview2/)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0078D6?logo=windows&logoColor=white)](https://www.microsoft.com/windows)
[![Tests](https://img.shields.io/badge/tests-41%20passing-brightgreen)](tests/e2e.mjs)
[![Version](https://img.shields.io/badge/version-1.1.0-informational)](app/AssemblyInfo.cs)
[![Status](https://img.shields.io/badge/status-stable-blue)](#roadmap)

</div>

Pizza dough is defined by ratios, not by cups and spoons: flour is always 100%,
and water, salt, oil and sugar are expressed relative to it. Scaling a recipe by
hand is fiddly, and the yeast dose depends on how long and how warm the dough
ferments. This app does both instantly, offline, in a native-feeling window — no
browser tab, no account, no dependencies.

---

## Table of contents

- [Features](#features)
- [Demo](#demo)
- [Tech stack](#tech-stack)
- [Installation](#installation)
- [Usage](#usage)
- [Configuration](#configuration)
- [How the yeast model works](#how-the-yeast-model-works)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Documentation](#documentation)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)

---

## Features

- **Baker's percentages, properly** — enter the number of dough balls and their
  weight; flour, water, salt, oil and sugar are derived from the flour weight
  (always 100%).
- **Four pizza styles on one click** — Neapolitan (AVPN), New York, Roman
  *Teglia* and a quick home dough, each with its own hydration, salt, oil,
  sugar and fermentation schedule.
- **Temperature- and time-aware yeast model** — equivalent fermentation hours
  from the Q10 rule (room + cold fermentation), converted into instant dry,
  fresh or active dry yeast.
- **Sane guardrails** — warnings for missing or very short fermentation, doses
  below 0.1 g, and a fridge warmer than 8 °C.
- **One-click recipe export** — copies a clean, pasteable recipe (ingredients,
  percentages, fermentation plan, ready time) to the clipboard.
- **Preparation timeline** — every step with the moment it should be finished.
- **Remembers your setup** — parameters and yeast type persist across restarts,
  with a reset button.
- **Light and dark theme** — follows the Windows app theme automatically.
- **Accessible and responsive** — labelled sliders, `aria-pressed` toggles,
  live-region toasts, WCAG AA contrast, usable down to 800 px.
- **Hardened shell** — CSP, a local virtual host, blocked external navigation
  and no browser profile left in the install folder.
- **Two ways to install** — a portable PowerShell installer and a proper Inno
  Setup package, both per-user and without administrator rights.
- **Bilingual interface** — English and Russian, switchable in the app header
  and picked up from the Windows display language on first run.

## Demo

<div align="center">

![Light theme](docs/images/main-light.png)

</div>

Running in the real WebView2 shell (dark theme, quick home dough, confirmation
toast after copying the recipe):

<div align="center">

![Running in WebView2](docs/images/webview2.png)

</div>

| Dark theme | Narrow window (800 px) |
|---|---|
| ![Dark theme](docs/images/dark.png) | ![Narrow layout](docs/images/narrow-800.png) |

> **Suggested demo assets for the repository page**
> 1. A **GIF of the main flow** (8–12 s): pick *New York*, drag the hydration
>    slider, watch the recipe and the timeline update, press **Copy recipe** and
>    show the toast. This is the feature that sells the app.
> 2. A **short GIF of the yeast model** (6–8 s): set 4 h at 22 °C + 24 h at 4 °C,
>    then switch to 3 h at 24 °C — the yeast dose jumps from 0.18 g to 0.78 g.
> 3. The static screenshots above (light, dark, 800 px, and the real WebView2
>    window).
> 4. Optional: a screenshot of the setup wizard next to the app window.
>
> Capture with ScreenToGif or Windows 11 Snipping Tool, keep each GIF under
> ~3 MB, and place the files in `docs/images/`.

## Tech stack

| Layer | Technology |
|---|---|
| Shell | C# 7, .NET Framework 4.8, WinForms |
| UI | Hand-written HTML5, CSS custom properties, vanilla ES5 JavaScript — no framework, no build step |
| Rendering | Microsoft Edge WebView2 (Evergreen Runtime), local virtual host with `DenyCors` |
| Persistence | `localStorage` inside the WebView2 profile (`%LOCALAPPDATA%\PizzaCalculator\WebView2`) |
| Build | `csc.exe` via `app/build.ps1` (no MSBuild, no NuGet restore) |
| Packaging | PowerShell portable installer + Inno Setup 6 (`installer/setup.iss`) |
| Tests | Node.js (ESM) driving headless Chrome/Edge over the Chrome DevTools Protocol — zero npm dependencies |

## Installation

### Requirements

- Windows 10 or 11 (x64)
- [.NET Framework 4.8](https://dotnet.microsoft.com/download/dotnet-framework/net48) — included in current Windows builds
- [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) — preinstalled on Windows 11 and most Windows 10 machines; the installers can bootstrap it offline from the bundled `MicrosoftEdgeWebview2Setup.exe`
- Optional: [Inno Setup 6.7+](https://jrsoftware.org/isinfo.php) to build the setup EXE, Node.js 18+ to run the tests

### Option A — portable installer (recommended for a checkout)

```powershell
# 1. Build the executable first (the binary is a build artifact and is not committed)
powershell -NoProfile -ExecutionPolicy Bypass -File .\app\build.ps1

# 2. Install per-user into %LOCALAPPDATA%\Programs\PizzaCalculator
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

`install.ps1` copies the app, creates a Start menu shortcut, a desktop shortcut
and an "Apps & features" entry, and drops `Uninstall.ps1` next to the app. Use
`-NoLaunch` to skip starting the app afterwards.

### Option B — Inno Setup package (recommended for releases)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\app\build.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\installer\build-setup.ps1
# -> PizzaCalculator-Setup-1.1.0.exe in the repository root
```

The produced setup installs per-user (`PrivilegesRequired=lowest`), offers a
desktop shortcut, installs the WebView2 Runtime if it is missing, and can be run
silently:

```powershell
.\PizzaCalculator-Setup-1.1.0.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP-
```

### Option C — run from the source tree

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\app\build.ps1
.\app\PizzaCalculator.exe
```

`app/` must stay together: the executable loads `index.html` from its own folder
through the `https://pizza.local` virtual host.

## Usage

1. Pick a **pizza style** — the sliders jump to that style's parameters.
2. Set how many **dough balls** you want and how heavy each one should be.
3. Adjust **hydration**, salt, oil and sugar in baker's percentages if you like.
4. Set your **fermentation plan**: room time and temperature, fridge time and
   temperature. The yeast type (instant dry, fresh, active dry) is a one-click
   toggle.
5. Read the **recipe panel** on the right — ingredients in grams, the yeast dose,
   the technical caption (`IDY %` of flour and the equivalent hours at 22 °C) and
   the preparation timeline.
6. Press **Copy recipe** to put a clean, formatted recipe on the clipboard:

```text
🍕 Pizza — dough recipe
────────────────────────────────
Balls: 6 × 250 g

Ingredients:
• Flour — 910 g
• Water — 564 g (62.0%)
• Salt — 25.5 g (2.8%)
• Yeast (instant dry (IDY)) — 1.10 g

Total dough weight: 1,500 g
Weight per ball: 250 g
Hydration: 62.0%

Fermentation:
• Room: 4 h at 22 °C
• Cold: 24 h at 4 °C
• Ready to bake in about 29.5 h
```

Keyboard and accessibility: every slider has an accessible name and
`aria-valuetext`, toggle buttons expose `aria-pressed`, the toast is a live
region, and Ctrl + `+`/`-`/wheel zooms the view.

### Presets

| Preset | Hydration | Salt | Oil | Sugar | Fermentation |
|---|---:|---:|---:|---:|---|
| Neapolitan (AVPN) | 62% | 2.8% | 0% | 0% | 4 h at 22 °C + 24 h at 4 °C |
| New York | 63% | 2.5% | 2.5% | 1.5% | 3 h at 22 °C + 24 h at 4 °C |
| Roman (Teglia) | 78% | 2.5% | 3% | 0% | 4 h at 22 °C + 48 h at 4 °C |
| Quick home | 65% | 2.2% | 2% | 1% | 3 h at 24 °C, no cold proof |

## Configuration

The app needs **no configuration file and no secrets** — there is nothing to put
into a `.env`. Settings are stored by the UI in `localStorage` under the key
`pizzaCalculator.state.v1` inside the WebView2 profile.

The interface language is part of the saved settings. On the first run the app
follows the Windows display language and falls back to English; the **EN** /
**RU** switch in the header changes it at any moment and the choice survives
restarts. `?lang=en` or `?lang=ru` in the page URL forces a language — the test
harness uses that to keep its assertions deterministic.

For development and diagnostics the shell reads three optional environment
variables:

| Variable | Purpose | Default |
|---|---|---|
| `PIZZA_DATA_DIR` | Directory for the WebView2 user-data profile. Useful for throw-away test profiles. | `%LOCALAPPDATA%\PizzaCalculator\WebView2` |
| `PIZZA_LOG_PATH` | Enables the diagnostic log and writes it to this file (startup, navigation, window fitting). Unset = no logging at all. | *(disabled)* |
| `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` | Extra WebView2/Chromium switches, e.g. `--remote-debugging-port=9334` for the integration test. | *(unset)* |

Build-time settings live in `installer/setup.iss` (`MyAppVersion`, `AppId`,
install directory) and in `app/AssemblyInfo.cs` (version metadata). The UI
parameters (ranges, defaults, presets) are declared at the top of the script
block in `app/index.html`.

## How the yeast model works

Yeast demand is driven by *equivalent fermentation hours at 22 °C*, using a Q10
of 2 (the fermentation rate doubles per 10 °C):

```text
E = roomTime  × 2^((roomTemp − 22) / 10)
  + coldTime  × 2^((coldTemp  − 22) / 10)

IDY% = A / E^p        with A = 0.024, p = 1.25
```

`E` is floored at 1 h and the dose is capped at 2.5% of the flour weight.
Fresh yeast is `IDY × 3`, active dry yeast is `IDY × 1.25`.

| Fermentation | IDY, % of flour |
|---|---:|
| 24 h at 20 °C | 0.054 |
| 24 h at 4 °C | 0.215 |
| 48 h at 4 °C | 0.090 |
| 96 h at 10 °C | 0.023 |
| 3 h at 24 °C | 0.512 |
| 4 h at 22 °C + 24 h at 4 °C | 0.121 |

These numbers are an engineering calibration based on published practice (AVPN,
Ooni, King Arthur, PizzaBlab, Tom Lehmann's tables), not a certified
technological method. Treat the output as a well-founded starting point and tune
it to your flour, room and taste.

## Project structure

```text
.
├── app/
│   ├── Program.cs                 # WinForms shell: window, WebView2 host, clipboard bridge
│   ├── AssemblyInfo.cs            # version metadata
│   ├── app.config / app.manifest  # .NET config and PerMonitorV2 DPI awareness
│   ├── build.ps1                  # csc build (no MSBuild, no NuGet)
│   ├── index.html                 # the whole UI: HTML, CSS and vanilla JS
│   ├── pizza.ico
│   └── Microsoft.Web.WebView2.*   # vendored WebView2 SDK assemblies
├── installer/
│   ├── setup.iss                  # Inno Setup script
│   └── build-setup.ps1            # builds the setup EXE
├── tests/
│   ├── e2e.mjs                    # 41 headless UI checks (CDP, no npm)
│   ├── integration-webview.mjs    # smoke test against the real shell
│   └── README.md                  # how to run every test layer
├── docs/
│   ├── TESTING.md                 # full test report and defect log
│   └── images/                    # screenshots used above
├── install.ps1                    # portable per-user installer
├── LICENSE
├── README.md
└── README.ru.md
```

## Testing

```powershell
# 41 headless UI checks (requires Chrome or Edge, no npm install)
node tests/e2e.mjs

# The same suite, filtered by test name
node tests/e2e.mjs --filter=yeast
```

The suite covers baker's percentage arithmetic, input validation and bounds,
presets, the yeast model reference points, copying, the timeline,
accessibility, dark theme, responsive layout, persistence, reset and the
interface languages. The page is loaded as `?lang=en`, so the assertions see the
English strings, and four checks switch to Russian and back, covering the
Russian number format (`1 500 г`, `4,2 г`) as well. It exits
non-zero on failure and writes `tests/last-run.json` plus screenshots into
`tests/screens/`.

The integration test attaches to the running app over the DevTools Protocol:

```powershell
$env:PIZZA_DATA_DIR = "$PWD\tests\appdata"
$env:PIZZA_LOG_PATH = "$PWD\tests\startup.log"
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=9334"
Start-Process .\app\PizzaCalculator.exe
Start-Sleep 6
node tests\integration-webview.mjs
```

See [tests/README.md](tests/README.md) for details and
[docs/TESTING.md](docs/TESTING.md) for the full report, including the 25 defects
that were found and fixed.

## Documentation

- [docs/TESTING.md](docs/TESTING.md) — test report, defect log, limitations and
  the pre-release checklist
- [tests/README.md](tests/README.md) — test harness documentation and reference
  values

## Roadmap

- [ ] Sign the executable and the setup package
- [ ] Verify multi-DPI behaviour at 150% and 200% and across monitors
- [ ] Add a dough-ball weight calculator based on pizza diameter and thickness
- [ ] Offer optional imperial units
- [ ] Add more interface languages beyond English and Russian

## Contributing

Issues and pull requests are welcome. Please keep the app dependency-free —
vanilla HTML/CSS/JS in `app/index.html` and plain C# in `app/Program.cs` — and
run `node tests/e2e.mjs` before opening a pull request. New yeast constants or
recipe changes are much easier to accept when they come with a reference point
added to the test table.

## License

Released under the [MIT License](LICENSE).

The vendored WebView2 SDK binaries in `app/` and `MicrosoftEdgeWebview2Setup.exe`
are distributed by Microsoft under their own licence terms; they are included
only to make offline builds and installs possible.
