# Run in an administrator PowerShell, after creating the student account and signing in to it once.
# Installs the lock screen and guard, makes the lock screen that account's shell, and closes
# the project folder to other accounts.
param([string]$Student = 'cbgpu-student', [string]$ProjectFolder = 'C:\01.Home')
$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
if (-not ([Security.Principal.WindowsPrincipal]$identity).IsInRole('Administrators')) { throw 'Run this in an administrator PowerShell.' }
$user = Get-LocalUser -Name $Student
if ($user.SID -eq $identity.User) { throw 'The student account must not be your own account.' }
if (Get-LocalGroupMember -SID 'S-1-5-32-544' | Where-Object { $_.SID -eq $user.SID }) { throw "$Student is an administrator. Use a standard account." }
$profilePath = (Get-ItemProperty "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList\$($user.SID)").ProfileImagePath
if (-not (Test-Path "$profilePath\NTUSER.DAT")) { throw "Sign in to $Student once, sign out, then run this again." }

$target = "$env:ProgramFiles\CbgpuPc"
Stop-ScheduledTask -TaskName 'CBGPU PC Guard' -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $target | Out-Null
Copy-Item "$PSScriptRoot\apps.json", "$PSScriptRoot\guard.ps1" $target -Force
& "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /codepage:65001 "/out:$target\CbgpuPc.exe" /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll "$PSScriptRoot\CbgpuPc.cs"
if ($LASTEXITCODE -ne 0) { throw 'Build failed.' }

# The lock screen replaces the desktop for this one account only.
& reg.exe load HKU\cbgpu-student "$profilePath\NTUSER.DAT" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Sign $Student out completely, then run this again." }
try {
  & reg.exe add 'HKU\cbgpu-student\Software\Microsoft\Windows NT\CurrentVersion\Winlogon' /v Shell /t REG_SZ /d "`"$target\CbgpuPc.exe`"" /f | Out-Null
  & reg.exe add 'HKU\cbgpu-student\Software\Microsoft\Windows\CurrentVersion\Policies\System' /v DisableTaskMgr /t REG_DWORD /d 1 /f | Out-Null
} finally { [gc]::Collect(); & reg.exe unload HKU\cbgpu-student | Out-Null }

# Folders at the top of C: are writable by every account. The servers run scripts from this one.
if (Test-Path $ProjectFolder) {
  & icacls.exe $ProjectFolder /inheritance:r /grant:r "*$($identity.User.Value):(OI)(CI)F" '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-18:(OI)(CI)F' /Q
}

$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$target\guard.ps1`" -Student $Student"
$trigger = @((New-ScheduledTaskTrigger -AtStartup), (New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 1)))
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit 0 -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName 'CBGPU PC Guard' -Action $action -Trigger $trigger -Settings $settings -User 'SYSTEM' -RunLevel Highest -Force | Out-Null
Start-ScheduledTask -TaskName 'CBGPU PC Guard'
'Installed. Lock your own account with Win+L and switch to the student account; do not sign out, or the servers stop.'
