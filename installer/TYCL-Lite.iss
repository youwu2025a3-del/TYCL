#define AppVersion GetEnv("TYCL_VERSION")
#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif

[Setup]
AppId={{A7E1F4C2-9B2D-4F6A-8C3E-2D5B7A9C1E4F}
AppName=TYCL Lite
AppVersion={#AppVersion}
AppVerName=TYCL Lite {#AppVersion}
AppPublisher=A3Y8
AppPublisherURL=https://github.com/youwu2025a3-del/TYCL
AppSupportURL=mailto:tianyi76@yeah.net
DefaultDirName={localappdata}\Programs\TYCL Lite
DefaultGroupName=TYCL Lite
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\dist-lite
OutputBaseFilename=TYCL-Lite-Setup-{#AppVersion}
SetupIconFile=..\src\assets\icon.ico
UninstallDisplayIcon={app}\TYCL Lite.exe
UninstallDisplayName=TYCL Lite {#AppVersion}
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
SetupLogging=yes
CloseApplications=yes
RestartApplications=no
ShowLanguageDialog=yes
UsePreviousAppDir=yes
ArchitecturesAllowed=x64compatible
VersionInfoVersion={#AppVersion}.0
VersionInfoCompany=A3Y8
VersionInfoDescription=TYCL Lite Installer
VersionInfoProductName=TYCL Lite
VersionInfoProductVersion={#AppVersion}

[Languages]
Name: "chinesesimplified"; MessagesFile: "languages\ChineseSimplified.isl"

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; GroupDescription: "附加图标："

[Files]
Source: "..\dist-lite\TYCL Lite-win32-x64\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\TYCL Lite"; Filename: "{app}\TYCL Lite.exe"; WorkingDir: "{app}"
Name: "{group}\卸载 TYCL Lite"; Filename: "{uninstallexe}"
Name: "{autodesktop}\TYCL Lite"; Filename: "{app}\TYCL Lite.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\TYCL Lite.exe"; Description: "启动 TYCL Lite"; Flags: nowait postinstall skipifsilent
