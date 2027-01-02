; Instalador por usuário: não pede senha de administrador.
#define Versao "1.2.0"
[Setup]
AppId={{7C0E5B0B-3B0C-4C55-9E0B-6B1E0B7D4A21}
AppName=Gráfica
AppVersion={#Versao}
AppPublisher=Automação de gráfica
DefaultDirName={localappdata}\Programs\GraficaWhatsApp
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
DisableWelcomePage=yes
DisableDirPage=yes
DisableProgramGroupPage=yes
OutputBaseFilename=Instalar-Grafica
SetupIconFile=grafica.ico
UninstallDisplayIcon={app}\grafica.ico
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=no

[Languages]
Name: "pt"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[InstallDelete]
Type: filesandordirs; Name: "{app}\python"

[Files]
Source: "montagem\python\*"; DestDir: "{app}\python"; Flags: recursesubdirs ignoreversion
Source: "grafica.ico"; DestDir: "{app}"; Flags: ignoreversion
Source: "GUIA-DO-CLIENTE.txt"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autodesktop}\Gráfica"; Filename: "{app}\python\pythonw.exe"; Parameters: "-I -m grafica abrir"; WorkingDir: "{app}"; IconFilename: "{app}\grafica.ico"
Name: "{autoprograms}\Gráfica\Gráfica"; Filename: "{app}\python\pythonw.exe"; Parameters: "-I -m grafica abrir"; WorkingDir: "{app}"; IconFilename: "{app}\grafica.ico"
Name: "{autoprograms}\Gráfica\Guia de uso"; Filename: "{app}\GUIA-DO-CLIENTE.txt"
Name: "{autoprograms}\Gráfica\Desinstalar"; Filename: "{uninstallexe}"
Name: "{userstartup}\Gráfica"; Filename: "{app}\python\pythonw.exe"; Parameters: "-I -m grafica abrir --silencioso"; WorkingDir: "{app}"; IconFilename: "{app}\grafica.ico"

[Run]
Filename: "{app}\python\pythonw.exe"; Parameters: "-I -m grafica abrir"; WorkingDir: "{app}"; Description: "Abrir a Gráfica agora"; Flags: postinstall nowait skipifsilent

[UninstallRun]
Filename: "{app}\python\pythonw.exe"; Parameters: "-I -m grafica parar"; RunOnceId: "parar"; Flags: waituntilterminated

[UninstallDelete]
; Só o programa. Os dados em %LOCALAPPDATA%\GraficaWhatsApp são preservados.
Type: filesandordirs; Name: "{app}\python"

[Code]
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Codigo: Integer;
  Py: String;
begin
  { Atualização: encerra a versão em uso antes de trocar os arquivos. }
  Py := ExpandConstant('{app}\python\pythonw.exe');
  if FileExists(Py) then
    Exec(Py, '-I -m grafica parar', '', SW_HIDE, ewWaitUntilTerminated, Codigo);
  Result := '';
end;
