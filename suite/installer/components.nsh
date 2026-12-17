!ifndef BUILD_UNINSTALLER
!include "MUI2.nsh"
!include "nsDialogs.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!include "StrFunc.nsh"
${StrStr}
!macro SuiteRestoreCheckbox Handle Id
  ${StrStr} $0 ",$SuiteComponents," ",${Id},"
  ${If} $0 == ""
    ${NSD_SetState} ${Handle} ${BST_UNCHECKED}
  ${Else}
    ${NSD_SetState} ${Handle} ${BST_CHECKED}
  ${EndIf}
!macroend
Var SuiteComponents
Var SuiteKtav
Var SuitePdf
Var SuiteAudio
!macro preInit
  ${If} ${isForAllUsers}
    MessageBox MB_ICONSTOP|MB_OK "This Suite candidate installs for the current Windows account only. / גרסה זו מותקנת עבור משתמש Windows הנוכחי בלבד." /SD IDOK
    SetErrorLevel 2
    Abort
  ${EndIf}
!macroend
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend
!macro customInit
  StrCpy $hasPerMachineInstallation "0"
  !insertmacro setInstallModePerUser
  StrCpy $SuiteComponents "shiur-player,ktav,otzar-seforim"
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/COMPONENTS=" $R1
  ${IfNot} ${Errors}
    StrCpy $SuiteComponents $R1
  ${EndIf}
!macroend
!macro customPageAfterChangeDir
  Page custom SuiteSelectComponents SuiteLeaveComponents
!macroend
Function SuiteSelectComponents
  ${If} $LANGUAGE == 1037
    !insertmacro MUI_HEADER_TEXT "יישומים" "בחירת יישומים להתקנה או לתיקון"
  ${Else}
    !insertmacro MUI_HEADER_TEXT "Applications" "Choose the applications to install or repair."
  ${EndIf}
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}
  nsDialogs::SetRTL $(^RTL)
  ${If} $LANGUAGE == 1037
    ${NSD_CreateLabel} 0 0 100% 32u "המסמכים, הספרים, ההקלטות וההגדרות שלך נשמרים במקומם. יש לסגור את היישומים שנבחרו לפני המשך ההתקנה."
  ${Else}
    ${NSD_CreateLabel} 0 0 100% 32u "Your documents, PDFs, recordings and saved settings stay where they are. Close the selected applications before continuing."
  ${EndIf}
  Pop $0
  ${NSD_CreateCheckbox} 8u 42u 95% 14u "ShiurPlayer — נגן שיעורים"
  Pop $SuiteAudio
  !insertmacro SuiteRestoreCheckbox $SuiteAudio shiur-player
  ${NSD_OnClick} $SuiteAudio SuiteSelectionChanged
  ${NSD_CreateCheckbox} 8u 68u 95% 14u "Ktav — כתב"
  Pop $SuiteKtav
  !insertmacro SuiteRestoreCheckbox $SuiteKtav ktav
  ${NSD_OnClick} $SuiteKtav SuiteSelectionChanged
  ${NSD_CreateCheckbox} 8u 94u 95% 14u "Otzar Seforim — אוצר הספרים"
  Pop $SuitePdf
  !insertmacro SuiteRestoreCheckbox $SuitePdf otzar-seforim
  ${NSD_OnClick} $SuitePdf SuiteSelectionChanged
  ${If} $LANGUAGE == 1037
    ${NSD_CreateLabel} 0 125u 100% 36u "מסך הבית של החבילה מותקן תמיד. הסרתו בהמשך משאירה את היישומים העצמאיים ואת כל הקבצים שלך."
  ${Else}
    ${NSD_CreateLabel} 0 125u 100% 36u "Suite Home is always installed. Removing Suite Home later keeps the independent applications and all user files."
  ${EndIf}
  Pop $0
  nsDialogs::Show
FunctionEnd
Function SuiteSelectionChanged
  Pop $0
  Call SuiteLeaveComponents
FunctionEnd
Function SuiteLeaveComponents
  StrCpy $SuiteComponents ""
  ${NSD_GetState} $SuiteAudio $0
  ${If} $0 == ${BST_CHECKED}
    StrCpy $SuiteComponents "shiur-player"
  ${EndIf}
  ${NSD_GetState} $SuiteKtav $0
  ${If} $0 == ${BST_CHECKED}
    ${If} $SuiteComponents == ""
      StrCpy $SuiteComponents "ktav"
    ${Else}
      StrCpy $SuiteComponents "$SuiteComponents,ktav"
    ${EndIf}
  ${EndIf}
  ${NSD_GetState} $SuitePdf $0
  ${If} $0 == ${BST_CHECKED}
    ${If} $SuiteComponents == ""
      StrCpy $SuiteComponents "otzar-seforim"
    ${Else}
      StrCpy $SuiteComponents "$SuiteComponents,otzar-seforim"
    ${EndIf}
  ${EndIf}
  ${If} $SuiteComponents == ""
    StrCpy $SuiteComponents "none"
  ${EndIf}
FunctionEnd
!macro customInstall
  DetailPrint "Verifying and installing the selected offline applications..."
  System::Call 'kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE", t "1") i.r0'
  ExecWait '"$INSTDIR\Sefer Suite.exe" "$INSTDIR\resources\suite-installer\install.cjs" "--components=$SuiteComponents" "--record=$INSTDIR\suite-installation.json"' $0
  System::Call 'kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE", t "") i.r1'
  ${If} $0 != 0
    MessageBox MB_ICONSTOP|MB_OK "A selected component could not be installed. Existing applications and files were kept. Close running applications and run Setup again. Details: %LOCALAPPDATA%\SeferSuite\last-install-error.json" /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
!macroend

!endif
