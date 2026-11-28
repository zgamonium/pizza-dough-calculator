# Tests

Three independent layers verify the calculator: a headless browser suite for the
UI and the math, a smoke test against the real WebView2 shell, and manual
acceptance checks for the two installers.

## 1. UI end-to-end tests (headless Chrome)

Run from the repository root:

```powershell
node tests/e2e.mjs
```

What the script does:

- serves `app/index.html` over a local HTTP server, so `localStorage` and the
  Clipboard API behave exactly as they do in WebView2;
- launches Chrome/Edge in headless mode and drives it over the Chrome DevTools
  Protocol (no npm dependencies at all);
- runs 41 checks: baker's percentage arithmetic, input bounds and validation,
  presets, the yeast model, recipe copying, the timeline, accessibility, dark
  theme, responsive layout, settings persistence, reset and the interface
  languages;
- opens the page as `?lang=en` so the English assertions are deterministic, and
  switches to Russian in four checks (labels, units, number format, persistence,
  `?lang=ru`);
- writes `tests/last-run.json` and screenshots into `tests/screens/`.

Filter a subset by name:

```powershell
node tests/e2e.mjs --filter=water
```

If Chrome refuses to start inside a sandboxed environment, run the command with
full access (in DSH: `sandbox_permissions: danger-full-access`). In a normal
Windows session `node tests/e2e.mjs` is enough.

## 2. WebView2 integration smoke test

The real application has to run with remote debugging enabled and with a
throw-away profile:

```powershell
$env:PIZZA_DATA_DIR = "$PWD\tests\appdata"
$env:PIZZA_LOG_PATH = "$PWD\tests\startup.log"
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=9334"
Start-Process .\app\PizzaCalculator.exe
Start-Sleep 6
node tests\integration-webview.mjs
```

The script verifies that `https://pizza.local/index.html` loads, that the recipe
recalculates, that presets apply, that copying through the host bridge works,
that settings persist, that reset works and that external navigation is blocked.
Output: `tests/webview2-smoke.json` and `tests/screens/webview2.png`.

`PIZZA_DATA_DIR` and `PIZZA_LOG_PATH` are diagnostics-only variables: without
them the profile lives in `%LOCALAPPDATA%\PizzaCalculator\WebView2` and no log
is written. The test needs an interactive desktop session, because it attaches
to the window that the WinForms shell actually opened.

## 3. Yeast model reference values

Constants: `Q10 = 2`, `A = 0.024`, `p = 1.25`, upper limit 2.5%, minimum
calculation window 1 h.

| Mode | Expected IDY, % of flour |
|---|---|
| 24 h at 20 °C | ~0.054 |
| 24 h at 4 °C | ~0.215 |
| 48 h at 4 °C | ~0.090 |
| 96 h at 10 °C | ~0.023 |
| 3 h at 24 °C | ~0.512 |
| 4 h at 22 °C + 24 h at 4 °C | ~0.121 |

The tolerances are declared in `tests/e2e.mjs` (0.003–0.02 percentage points,
depending on the reference point).

## 4. Installer acceptance checks

### Portable installer (`install.ps1`)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -NoLaunch
# check the shortcuts and the files, then:
powershell -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Programs\PizzaCalculator\Uninstall.ps1"
```

Install and uninstall were verified on 2026-11-26: copied files match by
SHA-256, the shortcuts and the "Apps & features" entry are created and removed,
and no non-ASCII text is mangled.

### Setup EXE (Inno Setup)

```powershell
# Build first (requires Inno Setup 6.7+):
powershell -NoProfile -ExecutionPolicy Bypass -File .\installer\build-setup.ps1

# Check silent install and uninstall:
.\PizzaCalculator-Setup-1.1.0.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP-
& "$env:LOCALAPPDATA\Programs\PizzaCalculator\unins000.exe" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART
```

The built `PizzaCalculator-Setup-1.1.0.exe` (Inno Setup 6.7.4) was verified:
the version info is correct, the installer deploys 8 files plus two shortcuts
and the HKCU uninstall entry, and the uninstaller removes the folder, the
shortcuts, the registry entry and the WebView2 data. Inside the agent sandbox
the run happened elevated, because writing shortcuts and registry values is
blocked there; on a normal machine the setup keeps
`PrivilegesRequired=lowest`.

See [../docs/TESTING.md](../docs/TESTING.md) for the full test report, the list
of defects that were found and fixed, and the remaining risks.
