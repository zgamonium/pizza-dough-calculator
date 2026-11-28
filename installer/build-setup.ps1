# Builds the Inno Setup installer (PizzaCalculator-Setup-<version>.exe)
# Requires Inno Setup 6.7+ so that the UTF-8 script is read correctly:
# https://jrsoftware.org/isinfo.php
# Run: powershell -NoProfile -ExecutionPolicy Bypass -File .\build-setup.ps1
$ErrorActionPreference = 'Stop'

$here = $PSScriptRoot
if (-not $here) { $here = Split-Path -Parent $MyInvocation.MyCommand.Path }

$candidates = @(
    (Join-Path $here 'tools\InnoSetup674\ISCC.exe'),
    'C:\Program Files (x86)\Inno Setup 6\ISCC.exe',
    'C:\Program Files\Inno Setup 6\ISCC.exe',
    (Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6\ISCC.exe')
)

$iscc = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $iscc) {
    throw 'ISCC.exe not found. Install Inno Setup 6 and build again.'
}

& $iscc (Join-Path $here 'setup.iss')
if ($LASTEXITCODE -ne 0) { throw "ISCC failed with exit code $LASTEXITCODE" }

Write-Host 'Done: the installer has been built in the project root.' -ForegroundColor Green
