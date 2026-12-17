param([Parameter(Mandatory=$true)][string]$Installer)
$ErrorActionPreference='Stop'
$Installer=(Resolve-Path $Installer).Path
$work=Join-Path $env:RUNNER_TEMP 'SeferSuite-Integration'
New-Item -ItemType Directory -Force $work | Out-Null
python suite/installer/create-fixtures.py $work
if($LASTEXITCODE -ne 0){throw 'Could not generate handoff fixtures.'}
$suiteHome=Join-Path $env:LOCALAPPDATA 'Programs\Sefer Suite\Sefer Suite.exe'
$record=Join-Path (Split-Path $suiteHome) 'suite-installation.json'
$apps=@{ktav=(Join-Path $env:LOCALAPPDATA 'Programs\Ktav\Ktav.exe'); 'otzar-seforim'=(Join-Path $env:LOCALAPPDATA 'Programs\Otzar Seforim\Otzar Seforim.exe'); 'shiur-player'=(Join-Path $env:LOCALAPPDATA 'Programs\ShiurPlayer\Shiur Player.exe')}
$markers=@(
 (Join-Path $env:APPDATA 'Sefer Suite\suite-preservation-test'),
 (Join-Path $env:APPDATA 'Ktav\ktav-data\suite-preservation-test'),
 (Join-Path $env:APPDATA 'ktav-word-processor\ktav-data\suite-preservation-test'),
 (Join-Path $env:APPDATA 'OtzarSeforim\suite-preservation-test'),
 (Join-Path $env:LOCALAPPDATA 'ShiurPlayerStandalone\suite-preservation-test')
)
$hashes=@{}
foreach($marker in $markers){New-Item -ItemType Directory -Force (Split-Path $marker)|Out-Null;[IO.File]::WriteAllText($marker,'Existing user data — שלום');$hashes[$marker]=(Get-FileHash $marker).Hash}
foreach($fixture in Get-ChildItem $work -File){$hashes[$fixture.FullName]=(Get-FileHash $fixture.FullName).Hash}
function Assert-Preserved {foreach($file in $hashes.Keys){if(!(Test-Path $file) -or (Get-FileHash $file).Hash -ne $hashes[$file]){throw "User fixture changed: $file"}}}
function Run-Checked($File,$Arguments){
 Write-Host "Checking: $File $Arguments"
 $taskProcess=Start-Process -FilePath $File -ArgumentList $Arguments -PassThru
 $null=$taskProcess.Handle
 if(!$taskProcess.WaitForExit(300000)){throw "Timed out: $File"}
 if($taskProcess.ExitCode -ne 0){throw "Process failed ($($taskProcess.ExitCode)): $File"}
}
function Wait-AppWindows($id) {
   $root=(Split-Path $apps[$id]).TrimEnd('\')+'\'
   $deadline=(Get-Date).AddSeconds(90)
   do {
     $windows=@(Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.Path -and $_.Path.StartsWith($root,[StringComparison]::OrdinalIgnoreCase) -and ($id -ne 'shiur-player' -or $_.ProcessName -eq 'pythonw') })
     if($windows.Count){break}
     if((Get-Date) -gt $deadline){throw "Protocol launch did not open an installed $id window."}
     Start-Sleep -Milliseconds 250
   }while($true)
   return $windows
}
function Close-AppWindow($id) {
   foreach($window in @(Wait-AppWindows $id)){if(!$window.CloseMainWindow()){throw "Could not close the test $id window."};if(!$window.WaitForExit(30000)){throw "$id did not close normally."}}
}
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
[StructLayout(LayoutKind.Sequential)] public struct SuiteSmokeRect { public int Left,Top,Right,Bottom; }
public static class SuiteSmokeWindows {
 [DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint action,uint parameter,out SuiteSmokeRect bounds,uint flags);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window,out SuiteSmokeRect bounds);
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr window,int command);
 [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr window);
 [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr window);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window,out uint processId);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
}
'@
Add-Type -AssemblyName System.Drawing
function Save-AppPreview($handle,$id) {
 $image=$null;$graphics=$null
 try {
   $bounds=[SuiteSmokeRect]::new()
   if(![SuiteSmokeWindows]::GetWindowRect($handle,[ref]$bounds)){throw 'Window bounds unavailable.'}
   $image=[Drawing.Bitmap]::new(($bounds.Right-$bounds.Left),($bounds.Bottom-$bounds.Top))
   $graphics=[Drawing.Graphics]::FromImage($image)
   $graphics.CopyFromScreen($bounds.Left,$bounds.Top,0,0,$image.Size)
   $image.Save((Join-Path $work ($id+'.png')),[Drawing.Imaging.ImageFormat]::Png)
 }catch{Write-Warning "App preview capture unavailable: $_"}
 finally{if($graphics){$graphics.Dispose()};if($image){$image.Dispose()}}
}
$rules=@()
$blockedPrograms=@($Installer,$suiteHome)+@($apps.Values)
$payloadRoot=Join-Path (Split-Path $suiteHome) 'resources\suite-payloads'
$cohort=Get-Content suite/installer/cohort.json -Raw|ConvertFrom-Json
$blockedPrograms+=@($cohort.applications|ForEach-Object {Join-Path $payloadRoot $_.file})
foreach($program in $blockedPrograms){$rules+=New-NetFirewallRule -DisplayName 'Sefer Suite offline candidate test' -Direction Outbound -Program $program -Action Block -Profile Any}
$staleKey='HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\000-SeferSuite-Stale-Test'
New-Item -Path $staleKey -Force | Out-Null
Set-ItemProperty $staleKey DisplayName 'Ktav'
Set-ItemProperty $staleKey DisplayVersion '99.0.0'
Set-ItemProperty $staleKey InstallLocation (Join-Path $work 'missing-old-Ktav')
try {
 & (Join-Path $PSScriptRoot 'smoke-installer-ui.ps1') -Installer $Installer
 if(Test-Path $suiteHome){throw 'Installer navigation test unexpectedly installed Home.'}
 Write-Host 'Checking: unsupported all-users installation is rejected before installing anything.'
 $rejectedProcess=Start-Process -FilePath $Installer -ArgumentList '/S /allusers /COMPONENTS=none' -PassThru
 $null=$rejectedProcess.Handle
 if(!$rejectedProcess.WaitForExit(30000) -or $rejectedProcess.ExitCode -eq 0){throw 'Unsupported all-users install was not safely rejected.'}
 if(Test-Path $suiteHome){throw 'Rejected all-users request installed Home.'}
 Assert-Preserved
 Run-Checked $Installer '/S /currentuser /COMPONENTS=none'
 if(!(Test-Path $suiteHome)){throw 'Suite Home was not installed.'}
 if((Get-Content $record -Raw | ConvertFrom-Json).results.Count -ne 0){throw 'Home-only install ran a component.'}
 foreach($app in $apps.Values){if(Test-Path $app){throw 'Home-only selection unexpectedly installed another app.'}}
 Assert-Preserved
 Run-Checked $Installer '/S /currentuser /COMPONENTS=ktav'
 $partial=Get-Content $record -Raw|ConvertFrom-Json
 if($partial.results.Count -ne 1 -or $partial.results[0].id -ne 'ktav'){throw 'Partial component selection did not select only Ktav.'}
 if(!(Test-Path $apps.ktav) -or (Test-Path $apps['otzar-seforim']) -or (Test-Path $apps['shiur-player'])){throw 'Partial install changed an unselected component.'}
 Assert-Preserved
 Run-Checked $Installer '/S /currentuser /COMPONENTS=shiur-player,ktav,otzar-seforim'
 $complete=Get-Content $record -Raw|ConvertFrom-Json
 if($complete.status -ne 'complete' -or $complete.applications.Count -ne 3){throw 'Combined install did not confirm all three components.'}
 foreach($app in $apps.Values){if(!(Test-Path $app)){throw "Missing installed app: $app"}}
 Assert-Preserved
 # Block bundled helper executables as well before testing normal app startup.
 foreach($appRoot in @($apps.Values|ForEach-Object {Split-Path $_})){
   foreach($helper in @(Get-ChildItem $appRoot -Filter *.exe -File -Recurse)){
     $rules+=New-NetFirewallRule -DisplayName 'Sefer Suite offline candidate helper test' -Direction Outbound -Program $helper.FullName -Action Block -Profile Any
   }
 }
 # Actual packaged Home verifies all three detected applications, language/RTL and bridge.
 Run-Checked $suiteHome '--smoke-test --smoke-test-all-apps'
 # Exercise the registered protocol through Home and wait for each real app window.
 foreach($id in @('ktav','otzar-seforim','shiur-player')) {
   Start-Process ('sefer-suite://launch?app='+$id)
   $unexpectedHome=@(Get-Process -Name 'Sefer Suite' -ErrorAction SilentlyContinue|Where-Object {$_.MainWindowHandle -ne 0})
   if($unexpectedHome.Count){throw 'App switching brought Home forward instead of staying out of the way.'}
   $null=Wait-AppWindows $id
   # Allow native/Tk startup and its initial window styling to finish before
   # testing user switching; an early HWND is not necessarily the final frame.
   Start-Sleep -Seconds 3
   $original=@(Wait-AppWindows $id)[0]
   $originalHandle=$original.MainWindowHandle
   [SuiteSmokeWindows]::ShowWindow($originalHandle,6)|Out-Null
   Start-Process ('sefer-suite://launch?app='+$id)
   $restoreDeadline=(Get-Date).AddSeconds(20)
   while([SuiteSmokeWindows]::IsIconic($originalHandle) -or [SuiteSmokeWindows]::GetForegroundWindow() -ne $originalHandle){
     if((Get-Date) -gt $restoreDeadline){throw "Switching did not restore and bring forward the running $id window."}
     Start-Sleep -Milliseconds 100
   }
   # MainWindowHandle can temporarily select the floating mini-player. Verify
   # ownership of the original foreground HWND rather than that heuristic.
   $ownerId=[uint32]0
   [SuiteSmokeWindows]::GetWindowThreadProcessId($originalHandle,[ref]$ownerId)|Out-Null
   $reused=@(Wait-AppWindows $id)
   if($reused.Count -ne 1 -or $reused[0].Id -ne $original.Id -or $ownerId -ne $original.Id){throw ("Switching reopened $id instead of reusing its window. Original PID=$($original.Id) HWND=$originalHandle; found: "+($reused|Select-Object Id,MainWindowHandle,MainWindowTitle|ConvertTo-Json -Compress))}
   # Foreground ownership changes before the native restore animation has
   # necessarily finished. Measure the fully restored frame, then capture it.
   Start-Sleep -Seconds 3
   if($id -eq 'shiur-player'){
     $bounds=[SuiteSmokeRect]::new();$usable=[SuiteSmokeRect]::new()
     if(![SuiteSmokeWindows]::GetWindowRect($originalHandle,[ref]$bounds) -or ![SuiteSmokeWindows]::SystemParametersInfo(0x0030,0,[ref]$usable,0)){throw 'Could not verify player work-area bounds.'}
     if($bounds.Left -lt ($usable.Left - 8) -or $bounds.Top -lt ($usable.Top - 8) -or $bounds.Right -gt ($usable.Right + 8) -or $bounds.Bottom -gt ($usable.Bottom + 8)){Save-AppPreview $originalHandle ($id+'-bounds-failure');throw ("Player controls extend outside the usable desktop or under the taskbar. Window=[$($bounds.Left),$($bounds.Top),$($bounds.Right),$($bounds.Bottom)] WorkArea=[$($usable.Left),$($usable.Top),$($usable.Right),$($usable.Bottom)]")}
     Write-Host ("Restored player bounds: [$($bounds.Left),$($bounds.Top),$($bounds.Right),$($bounds.Bottom)] WorkArea=[$($usable.Left),$($usable.Top),$($usable.Right),$($usable.Bottom)]")
   }
   Save-AppPreview $originalHandle $id
   [SuiteSmokeWindows]::ShowWindow($originalHandle,3)|Out-Null
   Start-Process ('sefer-suite://launch?app='+$id)
   Start-Sleep -Seconds 2
   if(![SuiteSmokeWindows]::IsZoomed($originalHandle)){throw "Switching changed the maximized $id window to normal size."}
   Close-AppWindow $id
   # Launchers may finish just after the native child closes. Do not repair a running app.
   Start-Sleep -Seconds 2
 }
 Start-Process 'sefer-suite://home'
 $homeDeadline=(Get-Date).AddSeconds(30)
 while(!@(Get-Process -Name 'Sefer Suite' -ErrorAction SilentlyContinue|Where-Object {$_.MainWindowHandle -ne 0}).Count){if((Get-Date) -gt $homeDeadline){throw 'Home did not open after app switching.'};Start-Sleep -Milliseconds 100}
 foreach($window in @(Get-Process -Name 'Sefer Suite' -ErrorAction SilentlyContinue | Where-Object {$_.MainWindowHandle -ne 0})){
   if(!$window.CloseMainWindow() -or !$window.WaitForExit(30000)){throw 'Could not close Suite Home after switching.'}
 }
 # Repeat installation repairs the same components, preserving profiles and documents.
 Run-Checked $Installer '/S /currentuser /COMPONENTS=shiur-player,ktav,otzar-seforim'
 Assert-Preserved
 # Existing apps must still work when Suite Home is removed.
 Run-Checked (Join-Path (Split-Path $suiteHome) 'Uninstall Sefer Suite.exe') '/S /currentuser'
 foreach($app in $apps.Values){if(!(Test-Path $app)){throw "Suite uninstall removed independent app: $app"}}
 Run-Checked $apps.ktav ('--suite-smoke-test "'+(Join-Path $work 'כתב & notes.txt')+'"')
 Run-Checked $apps['otzar-seforim'] ('--smoke-test-file-open "'+(Join-Path $work 'ספר & notes.pdf')+'"')
 Start-Process $apps['shiur-player']
 Close-AppWindow 'shiur-player'
 Assert-Preserved
 $result=@{status='passed'; checks=@('interactive component selections survive Back/Next',
    'unsupported all-users request rejected','home-only selection','stale uninstall record does not override the selected executable version','Ktav-only selection','all three components','same-version repair','registered-protocol launch of each actual app window','running minimized apps restore the same window and process','switching retains maximized windows','player fits the Windows desktop work area','all-app discovery and bilingual packaged Home','independent Ktav text handoff after Suite uninstall','independent PDF handoff after Suite uninstall','independent installed ShiurPlayer window after Suite uninstall','profile and source-file preservation'); applications=$complete.applications; limits=@('Automated per-user Windows candidate validation; production Authenticode signing and activation issuance remain separate.','ShiurPlayer actual VLC/native UI/install tests run in its component build job. Native checkbox Back/Next navigation is tested separately; physical-PC acceptance and a complete human installer review remain outstanding.')}
 $result|ConvertTo-Json -Depth 8|Set-Content (Join-Path $work 'result.json') -Encoding utf8
 Write-Host 'Combined Windows installer integration checks passed.'
}finally{Remove-Item $staleKey -Force -ErrorAction SilentlyContinue;foreach($rule in $rules){Remove-NetFirewallRule -Name $rule.Name}}
