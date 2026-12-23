# Run in an administrator PowerShell, with the student account signed out.
param([string]$Student = 'cbgpu-student')
$ErrorActionPreference = 'Stop'
$user = Get-LocalUser -Name $Student
$profilePath = (Get-ItemProperty "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList\$($user.SID)").ProfileImagePath
Stop-ScheduledTask -TaskName 'CBGPU PC Guard' -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName 'CBGPU PC Guard' -Confirm:$false -ErrorAction SilentlyContinue
& reg.exe load HKU\cbgpu-student "$profilePath\NTUSER.DAT" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Sign $Student out completely, then run this again." }
try {
  & reg.exe delete 'HKU\cbgpu-student\Software\Microsoft\Windows NT\CurrentVersion\Winlogon' /v Shell /f | Out-Null
  & reg.exe delete 'HKU\cbgpu-student\Software\Microsoft\Windows\CurrentVersion\Policies\System' /v DisableTaskMgr /f | Out-Null
} finally { [gc]::Collect(); & reg.exe unload HKU\cbgpu-student | Out-Null }
Remove-Item "$env:ProgramFiles\CbgpuPc" -Recurse -Force -Confirm:$false -ErrorAction SilentlyContinue
'Removed.'
