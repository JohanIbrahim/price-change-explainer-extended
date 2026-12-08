; pcx.iss - Inno Setup script for the Windows installer (SUBMISSION.md section 3).
; Build: npm run build, node installer/build.mjs, then
;   "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" /DAppVersion=1.0.0 installer\pcx.iss
; Output: installer\Output\PriceChangeExplainerExtended-Setup-<version>.exe
; Installs for the current user only (no administrator rights needed). The data (database and settings.json with the
; user's key) lives in %APPDATA%\PriceChangeExplainerExtended, outside the install folder, so updates keep it.

#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif

[Setup]
AppId={{6B0E3D52-7C1F-4B8E-9A4D-2F5C8E1A7B30}
AppName=Price Change Explainer Extended
AppVersion={#AppVersion}
AppPublisher=SHRDC Capstone 1
DefaultDirName={autopf}\PriceChangeExplainerExtended
DefaultGroupName=Price Change Explainer Extended
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=Output
OutputBaseFilename=PriceChangeExplainerExtended-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
LicenseFile=stage\LICENSE.txt
UninstallDisplayName=Price Change Explainer Extended
UninstallDisplayIcon={app}\node\node.exe
; an update closes a running copy first
CloseApplications=yes

[Files]
Source: "stage\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
; the launcher window: closing it stops the system
Name: "{autoprograms}\Price Change Explainer Extended"; Filename: "{app}\node\node.exe"; Parameters: """{app}\launch.mjs"""; WorkingDir: "{app}"; Comment: "Start the Price Change Explainer and open it in the browser"
Name: "{autodesktop}\Price Change Explainer Extended"; Filename: "{app}\node\node.exe"; Parameters: """{app}\launch.mjs"""; WorkingDir: "{app}"; Comment: "Start the Price Change Explainer and open it in the browser"

[Run]
Filename: "{app}\node\node.exe"; Parameters: """{app}\launch.mjs"""; WorkingDir: "{app}"; Description: "Start the Price Change Explainer now"; Flags: postinstall nowait skipifsilent

[Code]
// The uninstaller asks whether to remove the user's data too. The default answer is No.
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usPostUninstall then
    // SuppressibleMsgBox: a silent uninstall (/SUPPRESSMSGBOXES) takes the safe answer, No, instead of waiting
    if SuppressibleMsgBox('Also remove my data (accounts, submissions, the audit trail, settings and the AI key)?',
              mbConfirmation, MB_YESNO or MB_DEFBUTTON2, IDNO) = IDYES then
      DelTree(ExpandConstant('{userappdata}\PriceChangeExplainerExtended'), True, True, True);
end;
