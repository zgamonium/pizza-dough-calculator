; Installer for "Pizza Dough Calculator" (PizzaCalculator)
; Compiles with Inno Setup 6 (ISCC.exe)
; The installer is bilingual (English and Russian). Inno Setup selects the
; language automatically from the Windows UI language; both .isl files below
; also provide translated built-in wizard messages.

#define MyAppName "Pizza Dough Calculator"
#define MyAppNameEn "PizzaCalculator"
#define MyAppVersion "1.1.0"
#define MyAppPublisher "PizzaCalculator"
#define MyAppExeName "PizzaCalculator.exe"

[Setup]
AppId=8A3C2F1E-4B5D-4E6F-9A7B-1C2D3E4F5A6B
AppName={cm:AppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\Programs\{#MyAppNameEn}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..
OutputBaseFilename=PizzaCalculator-Setup-{#MyAppVersion}
SetupIconFile=..\app\pizza.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
UninstallDisplayName={cm:AppName}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
ArchitecturesAllowed=x64compatible
SetupLogging=yes
VersionInfoVersion={#MyAppVersion}
VersionInfoDescription=Setup for "Pizza Dough Calculator"
VersionInfoProductName={#MyAppName}

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "ru"; MessagesFile: "compiler:Languages\Russian.isl"

[CustomMessages]
; Language-specific entries use the internal language name from [Languages]
; followed by a dot; the active language picks the matching variant.
en.AppName=Pizza Dough Calculator
ru.AppName=Калькулятор теста для пиццы
en.CreateDesktopIcon=Create a desktop shortcut
ru.CreateDesktopIcon=Создать ярлык на рабочем столе
en.AdditionalTasks=Additional tasks:
ru.AdditionalTasks=Дополнительные задачи:
en.LaunchApp=Launch Pizza Dough Calculator
ru.LaunchApp=Запустить калькулятор теста для пиццы
en.InstallFolderCreateFailed=The install folder could not be created:
ru.InstallFolderCreateFailed=Не удалось создать папку установки:
en.InstallFolderAccessHint=Check your access rights and run the setup again.
ru.InstallFolderAccessHint=Проверьте права доступа и запустите установку снова.
en.InstallFolderNotWritable=The install folder is not writable:
ru.InstallFolderNotWritable=Папка установки недоступна для записи:
en.InstallFolderLockedHint=The folder may be locked by another process or protected by antivirus software.
ru.InstallFolderLockedHint=Возможно, папка заблокирована другим процессом или защищена антивирусной программой.
en.FixAndRerun=Fix the problem and run the setup again.
ru.FixAndRerun=Устраните проблему и запустите установку снова.
en.WebView2Required=This application requires the WebView2 Runtime.
ru.WebView2Required=Для работы приложения требуется среда выполнения WebView2.
en.WebView2InstallNow=It usually ships with Windows 10/11. Install it now?
ru.WebView2InstallNow=Обычно она входит в состав Windows 10/11. Установить её сейчас?
en.WebView2StartFailed=The WebView2 Runtime setup could not be started.
ru.WebView2StartFailed=Не удалось запустить установку среды выполнения WebView2.
en.WebView2DownloadManual=Download it manually from the Microsoft website.
ru.WebView2DownloadManual=Скачайте её вручную с веб-сайта Microsoft.
en.WebView2ExitCode=The WebView2 Runtime setup exited with code %1.
ru.WebView2ExitCode=Установка среды выполнения WebView2 завершилась с кодом %1.
en.WebView2ExitCodeHint=Download the current installer from the Microsoft website.
ru.WebView2ExitCodeHint=Скачайте актуальный установщик с веб-сайта Microsoft.
en.WebView2RequiredToStart=The application cannot start without the WebView2 Runtime.
ru.WebView2RequiredToStart=Приложение не может запуститься без среды выполнения WebView2.
en.WebView2InstallAndRelaunch=Install it from the Microsoft website and launch the application again.
ru.WebView2InstallAndRelaunch=Установите её с веб-сайта Microsoft и запустите приложение снова.

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalTasks}"

[Files]
Source: "..\app\{#MyAppExeName}"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\app\{#MyAppExeName}.config"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\app\Microsoft.Web.WebView2.Core.dll"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\app\Microsoft.Web.WebView2.WinForms.dll"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\app\WebView2Loader.dll"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\app\index.html"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\app\MicrosoftEdgeWebview2Setup.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchApp}"; Flags: nowait postinstall skipifsilent

[InstallDelete]
; Leftovers from the portable installer and the WebView2 profile that older
; versions created inside the application folder
Type: files; Name: "{app}\Uninstall.ps1"
Type: filesandordirs; Name: "{app}\PizzaCalculator.exe.WebView2"

[Registry]
; Drop the portable installer's uninstall entry so no stale uninstaller is left
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Uninstall\PizzaCalculator"; Flags: deletekey

[UninstallDelete]
; The old in-app WebView2 profile (pre-1.1) and the data directory of this version
Type: filesandordirs; Name: "{app}\PizzaCalculator.exe.WebView2"
Type: filesandordirs; Name: "{localappdata}\PizzaCalculator\WebView2"
Type: dirifempty; Name: "{app}"

[Code]
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  AppDir, TestFile: String;
begin
  Result := '';
  AppDir := WizardDirValue;

  if not ForceDirectories(AppDir) then
  begin
    Result := CustomMessage('InstallFolderCreateFailed') + #13#10 + AppDir + #13#10 +
              CustomMessage('InstallFolderAccessHint');
    Exit;
  end;

  TestFile := AddBackslash(AppDir) + '.write-test';
  if not SaveStringToFile(TestFile, 'test', False) then
  begin
    Result := CustomMessage('InstallFolderNotWritable') + #13#10 + AppDir + #13#10 +
              CustomMessage('InstallFolderLockedHint') + #13#10 +
              CustomMessage('FixAndRerun');
    Exit;
  end;
  DeleteFile(TestFile);
end;

function IsWebView2Installed(): Boolean;
var
  V: String;
begin
  Result :=
    RegQueryStringValue(HKLM64, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', V) or
    RegQueryStringValue(HKLM32, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', V) or
    RegQueryStringValue(HKCU, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', V);
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  ResultCode: Integer;
begin
  if CurStep = ssPostInstall then
  begin
    if not IsWebView2Installed() then
    begin
      if WizardSilent or (MsgBox(CustomMessage('WebView2Required') + #13#10 +
                CustomMessage('WebView2InstallNow'),
                mbConfirmation, MB_YESNO) = IDYES) then
      begin
        if not Exec(ExpandConstant('{tmp}\MicrosoftEdgeWebview2Setup.exe'),
                    '/silent /install', '', SW_HIDE, ewWaitUntilTerminated, ResultCode) then
          MsgBox(CustomMessage('WebView2StartFailed') + #13#10 +
                 CustomMessage('WebView2DownloadManual'), mbError, MB_OK)
        else if ResultCode <> 0 then
          MsgBox(FmtMessage(CustomMessage('WebView2ExitCode'), [IntToStr(ResultCode)]) + #13#10 +
                 CustomMessage('WebView2ExitCodeHint'), mbError, MB_OK);
      end
      else
        MsgBox(CustomMessage('WebView2RequiredToStart') + #13#10 +
               CustomMessage('WebView2InstallAndRelaunch'),
               mbError, MB_OK);
    end;
  end;
end;
