# Portable installer for "Pizza Dough Calculator" (no administrator rights)
# Run: right-click the file -> "Run with PowerShell"
# Or:  powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
param(
    [switch]$NoLaunch
)

$ErrorActionPreference = 'Stop'

# Console text follows the Windows UI language; the generated uninstaller
# stays English and ASCII-safe (see the template below).
$uiCulture = Get-UICulture
$isRussian = $uiCulture.Name -like 'ru*'

function Get-Text {
    param([string]$English, [string]$Russian)
    if ($isRussian) { return $Russian }
    return $English
}

$appName = 'Pizza Dough Calculator'
$appNameEn = 'PizzaCalculator'
$appVersion = '1.1.0'
$here = $PSScriptRoot
if (-not $here) { $here = Split-Path -Parent $MyInvocation.MyCommand.Path }
$srcApp = Join-Path $here 'app'
$dest = Join-Path $env:LOCALAPPDATA "Programs\$appNameEn"
$dataDir = Join-Path $env:LOCALAPPDATA "$appNameEn\WebView2"
$uninstKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\PizzaCalculator'

function Test-WebView2Runtime {
    $paths = @(
        'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
        'HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
        'HKCU:\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
    )
    foreach ($key in $paths) {
        $pv = (Get-ItemProperty -Path $key -ErrorAction SilentlyContinue).pv
        if ($pv) { return $pv }
    }

    $roots = @()
    $pf86 = ${env:ProgramFiles(x86)}
    if ($pf86) { $roots += Join-Path $pf86 'Microsoft\EdgeWebView\Application' }
    if ($env:ProgramFiles) { $roots += Join-Path $env:ProgramFiles 'Microsoft\EdgeWebView\Application' }
    $roots = $roots | Where-Object { Test-Path $_ }

    foreach ($root in $roots) {
        $found = Get-ChildItem $root -Recurse -Filter 'msedgewebview2.exe' -ErrorAction SilentlyContinue |
            Select-Object -First 1
        if ($found) { return $found.VersionInfo.FileVersion }
    }
    return $null
}

if (Test-Path (Join-Path $dest 'unins000.exe')) {
    Write-Host (Get-Text 'The application is already installed by the PizzaCalculator-Setup installer.' 'Приложение уже установлено установщиком PizzaCalculator-Setup.') -ForegroundColor Yellow
    Write-Host (Get-Text 'Use "Apps & features" to update or remove it.' 'Используйте раздел «Приложения и возможности», чтобы обновить или удалить его.')
    exit 0
}

$webView2 = Test-WebView2Runtime
if (-not $webView2) {
    $bootstrapper = Join-Path $srcApp 'MicrosoftEdgeWebview2Setup.exe'
    if (Test-Path $bootstrapper) {
        Write-Host (Get-Text 'WebView2 Runtime not found, installing...' 'Среда выполнения WebView2 не найдена, выполняется установка...') -ForegroundColor Cyan
        $installer = Start-Process -FilePath $bootstrapper -ArgumentList '/silent', '/install' -Wait -PassThru
        if ($installer.ExitCode -ne 0) {
            throw (Get-Text "The WebView2 Runtime could not be installed (exit code $($installer.ExitCode)). Download it from the Microsoft website." "Не удалось установить среду выполнения WebView2 (код выхода $($installer.ExitCode)). Скачайте её с веб-сайта Microsoft.")
        }
        $webView2 = Test-WebView2Runtime
    }
    if (-not $webView2) {
        Write-Warning (Get-Text 'The WebView2 Runtime was not detected. The application may not start.' 'Среда выполнения WebView2 не обнаружена. Приложение может не запуститься.')
    }
} else {
    Write-Host (Get-Text "WebView2 Runtime: $webView2" "Среда выполнения WebView2: $webView2") -ForegroundColor DarkGray
}

$running = Get-Process -Name $appNameEn -ErrorAction SilentlyContinue
if ($running) {
    Write-Host (Get-Text 'Closing the running application...' 'Закрытие запущенного приложения...') -ForegroundColor DarkYellow
    $running | Stop-Process -Force
}

New-Item -ItemType Directory -Force -Path $dest | Out-Null

$files = @(
    'PizzaCalculator.exe',
    'PizzaCalculator.exe.config',
    'Microsoft.Web.WebView2.Core.dll',
    'Microsoft.Web.WebView2.WinForms.dll',
    'WebView2Loader.dll',
    'index.html'
)
foreach ($file in $files) {
    $source = Join-Path $srcApp $file
    if (-not (Test-Path $source)) { throw (Get-Text "File not found: $source" "Файл не найден: $source") }
    Copy-Item -LiteralPath $source -Destination $dest -Force
}

$ws = New-Object -ComObject WScript.Shell
$exe = Join-Path $dest 'PizzaCalculator.exe'

$desktopDir = [Environment]::GetFolderPath('Desktop')
$desktopLnk = Join-Path $desktopDir "$appName.lnk"
$lnk = $ws.CreateShortcut($desktopLnk)
$lnk.TargetPath = $exe
$lnk.WorkingDirectory = $dest
$lnk.IconLocation = "$exe,0"
$lnk.Description = $appName
$lnk.Save()

$programsDir = [Environment]::GetFolderPath('Programs')
$startLnk = Join-Path $programsDir "$appName.lnk"
$lnk2 = $ws.CreateShortcut($startLnk)
$lnk2.TargetPath = $exe
$lnk2.WorkingDirectory = $dest
$lnk2.IconLocation = "$exe,0"
$lnk2.Description = $appName
$lnk2.Save()

# Uninstaller: removes the program files, the WebView2 data, both shortcuts and
# the entry in "Apps & features".
$uninst = Join-Path $dest 'Uninstall.ps1'
$uninstTemplate = @'
$ErrorActionPreference = 'SilentlyContinue'
Get-Process PizzaCalculator | Stop-Process -Force
Start-Sleep -Milliseconds 300
Remove-Item -LiteralPath '__DEST__' -Recurse -Force
Remove-Item -LiteralPath '__DATA__' -Recurse -Force
Remove-Item -LiteralPath '__DESKTOP__' -Force
Remove-Item -LiteralPath '__STARTMENU__' -Force
Remove-Item -LiteralPath '__UNINSTKEY__' -Recurse -Force
Write-Host 'The application has been removed.'
'@
$uninstContent = $uninstTemplate
$uninstContent = $uninstContent.Replace('__DEST__', $dest.Replace("'", "''"))
$uninstContent = $uninstContent.Replace('__DATA__', $dataDir.Replace("'", "''"))
$uninstContent = $uninstContent.Replace('__DESKTOP__', $desktopLnk.Replace("'", "''"))
$uninstContent = $uninstContent.Replace('__STARTMENU__', $startLnk.Replace("'", "''"))
$uninstContent = $uninstContent.Replace('__UNINSTKEY__', $uninstKey.Replace("'", "''"))
[System.IO.File]::WriteAllText($uninst, $uninstContent, (New-Object System.Text.UTF8Encoding($true)))

New-Item -Path $uninstKey -Force | Out-Null
$estimatedKb = 0
Get-ChildItem -LiteralPath $dest -File -ErrorAction SilentlyContinue |
    ForEach-Object { $estimatedKb += [int][Math]::Ceiling($_.Length / 1KB) }
$uninstallCmd = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "' + $uninst + '"'
Set-ItemProperty -Path $uninstKey -Name 'DisplayName' -Value $appName
Set-ItemProperty -Path $uninstKey -Name 'DisplayVersion' -Value $appVersion
Set-ItemProperty -Path $uninstKey -Name 'Publisher' -Value 'PizzaCalculator'
Set-ItemProperty -Path $uninstKey -Name 'InstallLocation' -Value $dest
Set-ItemProperty -Path $uninstKey -Name 'DisplayIcon' -Value "$exe,0"
Set-ItemProperty -Path $uninstKey -Name 'UninstallString' -Value $uninstallCmd
Set-ItemProperty -Path $uninstKey -Name 'QuietUninstallString' -Value $uninstallCmd
New-ItemProperty -Path $uninstKey -Name 'NoModify' -Value 1 -PropertyType DWord -Force | Out-Null
New-ItemProperty -Path $uninstKey -Name 'NoRepair' -Value 1 -PropertyType DWord -Force | Out-Null
New-ItemProperty -Path $uninstKey -Name 'EstimatedSize' -Value $estimatedKb -PropertyType DWord -Force | Out-Null

Write-Host ''
Write-Host (Get-Text 'Done! The application is installed.' 'Готово! Приложение установлено.') -ForegroundColor Green
Write-Host (Get-Text "Folder: $dest" "Папка: $dest")
Write-Host (Get-Text "Uninstall: $uninst" "Удаление: $uninst")

if (-not $NoLaunch) {
    Start-Process -FilePath $exe -WorkingDirectory $dest
}
