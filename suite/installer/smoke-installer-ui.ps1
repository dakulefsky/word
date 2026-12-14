param([Parameter(Mandatory=$true)][string]$Installer)
$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class SuiteInstallerUI {
 public delegate bool EnumProc(IntPtr window,IntPtr parameter);
 [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc callback,IntPtr parameter);
 [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr window,EnumProc callback,IntPtr parameter);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr window,StringBuilder text,int size);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr window,StringBuilder text,int size);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
 [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr window);
 [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr window,uint message,IntPtr first,IntPtr second);
 [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr window,uint message,IntPtr first,IntPtr second);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window,out uint processId);
}
'@
function Window-Text($handle){$text=[Text.StringBuilder]::new(512);[SuiteInstallerUI]::GetWindowText($handle,$text,$text.Capacity)|Out-Null;return $text.ToString()}
function Setup-Windows {
 $found=[Collections.Generic.List[IntPtr]]::new()
 [SuiteInstallerUI]::EnumWindows({param($handle,$unused)
   $class=[Text.StringBuilder]::new(128);[SuiteInstallerUI]::GetClassName($handle,$class,$class.Capacity)|Out-Null
   if([SuiteInstallerUI]::IsWindowVisible($handle) -and $class.ToString() -eq '#32770' -and (Window-Text $handle) -like '*Sefer Suite*'){$found.Add($handle)}
   return $true
 },[IntPtr]::Zero)|Out-Null
 return $found.ToArray()
}
function Children($handle){
 $found=[Collections.Generic.List[IntPtr]]::new()
 [SuiteInstallerUI]::EnumChildWindows($handle,{param($child,$unused)
   if([SuiteInstallerUI]::IsWindowVisible($child)){$found.Add($child)};return $true
 },[IntPtr]::Zero)|Out-Null
 return $found.ToArray()
}
function Find-Control($handle,$pattern){return @(Children $handle|Where-Object {$class=[Text.StringBuilder]::new(64);[SuiteInstallerUI]::GetClassName($_,$class,$class.Capacity)|Out-Null; $class.ToString() -eq 'Button' -and (Window-Text $_).Replace('&','') -like $pattern -and [SuiteInstallerUI]::IsWindowEnabled($_)})|Select-Object -First 1}
function Click-Control($handle){if(!$handle){throw 'Installer control was not found.'};[SuiteInstallerUI]::PostMessage($handle,0x00F5,[IntPtr]::Zero,[IntPtr]::Zero)|Out-Null}
function Wait-For($condition,$description){$until=(Get-Date).AddSeconds(30);while(!(& $condition)){if((Get-Date) -gt $until){throw "Installer UI timed out: $description"};Start-Sleep -Milliseconds 100}}
$owned=[Collections.Generic.HashSet[int]]::new()
try {
 Start-Process -FilePath $Installer -ArgumentList '/currentuser'|Out-Null
 Wait-For {@(Setup-Windows).Count -gt 0} 'setup window'
 $setup=@(Setup-Windows)[0];$ownerId=[uint32]0;[SuiteInstallerUI]::GetWindowThreadProcessId($setup,[ref]$ownerId)|Out-Null;$null=$owned.Add([int]$ownerId)
 for($page=0;$page -lt 6;$page++){
   if(Find-Control $setup 'ShiurPlayer*'){break}
   $next=Find-Control $setup 'Next*';if(!$next){$next=Find-Control $setup 'I Agree'}
   if(!$next){throw ('Cannot safely advance installer page: '+((Children $setup|ForEach-Object {Window-Text $_}) -join ' | '))}
   Click-Control $next;Start-Sleep -Milliseconds 500
 }
 $audio=Find-Control $setup 'ShiurPlayer*';$ktav=Find-Control $setup 'Ktav*';$pdf=Find-Control $setup 'Otzar Seforim*'
 if(!$audio -or !$ktav -or !$pdf){throw 'Component checkboxes were not displayed.'}
 foreach($box in @($audio,$ktav,$pdf)){if([SuiteInstallerUI]::SendMessage($box,0x00F0,[IntPtr]::Zero,[IntPtr]::Zero).ToInt32() -ne 1){throw 'Default component was not selected.'}}
 Click-Control $audio
 Wait-For {[SuiteInstallerUI]::SendMessage($audio,0x00F0,[IntPtr]::Zero,[IntPtr]::Zero).ToInt32() -eq 0} 'unselect audio'
 Click-Control (Find-Control $setup '*Back*')
 Wait-For {!(Find-Control $setup 'ShiurPlayer*')} 'return to directory page'
 Click-Control (Find-Control $setup 'Next*')
 Wait-For {Find-Control $setup 'ShiurPlayer*'} 'return to component page'
 $audio=Find-Control $setup 'ShiurPlayer*';$ktav=Find-Control $setup 'Ktav*';$pdf=Find-Control $setup 'Otzar Seforim*'
 if([SuiteInstallerUI]::SendMessage($audio,0x00F0,[IntPtr]::Zero,[IntPtr]::Zero).ToInt32() -ne 0){throw 'Back/Next reset the audio selection.'}
 foreach($box in @($ktav,$pdf)){if([SuiteInstallerUI]::SendMessage($box,0x00F0,[IntPtr]::Zero,[IntPtr]::Zero).ToInt32() -ne 1){throw 'Back/Next changed a selected component.'}}
 Write-Host 'Actual installer UI passed: component choices survive Back/Next.'
} finally {
 foreach($window in @(Setup-Windows)){[SuiteInstallerUI]::PostMessage($window,0x0010,[IntPtr]::Zero,[IntPtr]::Zero)|Out-Null}
 $until=(Get-Date).AddSeconds(10)
 while(@(Setup-Windows).Count -and (Get-Date) -lt $until){
   foreach($window in @(Setup-Windows)){$yes=Find-Control $window 'Yes';if($yes){Click-Control $yes}}
   Start-Sleep -Milliseconds 100
 }
 foreach($id in $owned){$process=Get-Process -Id $id -ErrorAction SilentlyContinue;if($process){$process.Kill();$process.WaitForExit(10000)|Out-Null}}
}
