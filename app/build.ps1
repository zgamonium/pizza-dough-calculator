# Build "Pizza Dough Calculator" (.NET Framework 4.x, no MSBuild required)
# Run: right-click -> "Run with PowerShell"
$ErrorActionPreference = 'Stop'

$here = $PSScriptRoot
if (-not $here) { $here = Split-Path -Parent $MyInvocation.MyCommand.Path }

$csc = @(
    'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe',
    'C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe'
) | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $csc) {
    throw 'C# compiler not found (.NET Framework 4.x). Install .NET Framework 4.8.'
}

$exe = Join-Path $here 'PizzaCalculator.exe'
if (Get-Process PizzaCalculator -ErrorAction SilentlyContinue) {
    throw 'The application is running. Close it and build again.'
}

$cscArgs = @(
    '/nologo',
    '/target:winexe',
    '/platform:anycpu',
    ('/out:' + $exe),
    ('/win32icon:' + (Join-Path $here 'pizza.ico')),
    ('/win32manifest:' + (Join-Path $here 'app.manifest')),
    '/reference:System.dll',
    '/reference:System.Core.dll',
    '/reference:System.Windows.Forms.dll',
    '/reference:System.Drawing.dll',
    ('/reference:' + (Join-Path $here 'Microsoft.Web.WebView2.Core.dll')),
    ('/reference:' + (Join-Path $here 'Microsoft.Web.WebView2.WinForms.dll')),
    (Join-Path $here 'Program.cs'),
    (Join-Path $here 'AssemblyInfo.cs')
)

& $csc $cscArgs
if ($LASTEXITCODE -ne 0) { throw "Compilation failed with exit code $LASTEXITCODE" }

Copy-Item (Join-Path $here 'app.config') (Join-Path $here 'PizzaCalculator.exe.config') -Force

Write-Host 'Done: PizzaCalculator.exe has been built.' -ForegroundColor Green
