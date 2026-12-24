# Runs as SYSTEM. Stops everything in the student account that the current booking does not
# allow. It never touches another account. -DryRun only prints what it would do, once.
param([string]$Student = 'cbgpu-student', [switch]$DryRun)
$ErrorActionPreference = 'Continue'
$apps = Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot 'apps.json') | ConvertFrom-Json
$windows = "$env:SystemRoot\"
$lock = Join-Path $PSScriptRoot 'CbgpuPc.exe'
# Windows tools that could stop the lock or change the system.
$blocked = 'taskmgr.exe', 'regedit.exe', 'mmc.exe', 'control.exe', 'msconfig.exe', 'systemsettings.exe', 'perfmon.exe'
# Shells and runtimes that development tools need, only during a booking.
$duringBooking = @("$env:ProgramFiles\Git\", "$env:ProgramFiles\dotnet\", "${env:ProgramFiles(x86)}\Microsoft\Edge", "${env:ProgramFiles(x86)}\Microsoft\EdgeWebView\", "$env:ProgramData\NVIDIA", "$env:ProgramFiles\NVIDIA")
$signed = @{}

function Test-Publisher($path, $publisher) {
  if (-not $signed.ContainsKey($path)) {
    $s = Get-AuthenticodeSignature -LiteralPath $path
    $signed[$path] = if ($s.Status -eq 'Valid') { $s.SignerCertificate.Subject } else { '' }
  }
  return $signed[$path] -like "*O=`"$publisher`"*"
}

function Test-Allowed($name, $path, $booking) {
  if ($blocked -contains $name.ToLower()) { return $false }
  if (-not $path) { return $true }
  if ($path -eq $lock -or $path.StartsWith($windows, 'OrdinalIgnoreCase')) { return $true }
  if (-not $booking) { return $false }
  foreach ($folder in $duringBooking) { if ($path.StartsWith($folder, 'OrdinalIgnoreCase')) { return $true } }
  foreach ($id in $booking.apps) {
    $app = $apps.$id
    if (-not $app) { continue }
    foreach ($folder in $app.folders) { if ($path.StartsWith($folder, 'OrdinalIgnoreCase')) { return $true } }
    # Programs that install per user sit in a folder the student can write to: trust the signature, not the path.
    if ($app.publisher -and (Test-Publisher $path $app.publisher)) { return $true }
  }
  return $false
}

$had = $false
$missingLock = 0
while ($true) {
  $booking = $null
  $known = $true
  try { $booking = (Invoke-RestMethod 'http://127.0.0.1:3200/api/pc/agent' -TimeoutSec 10).active } catch { $known = $false }

  $sessions = @{}
  foreach ($p in Get-CimInstance Win32_Process) {
    $owner = Invoke-CimMethod -InputObject $p -MethodName GetOwner -ErrorAction SilentlyContinue
    if ($owner.User -ne $Student) { continue }
    if (-not $sessions.ContainsKey($p.SessionId)) { $sessions[$p.SessionId] = $false }
    if ($p.ExecutablePath -eq $lock) { $sessions[$p.SessionId] = $true }
    if (-not (Test-Allowed $p.Name $p.ExecutablePath $booking)) {
      if ($DryRun) { "would stop $($p.Name)  $($p.ExecutablePath)" }
      else { Stop-Process -Id $p.ProcessId -Force -Confirm:$false -ErrorAction SilentlyContinue }
    }
  }

  # A booking that just ended, or a session without the lock screen, is signed out.
  $ended = $known -and $had -and -not $booking
  $anyUnlocked = $sessions.Count -gt 0 -and ($sessions.Values -contains $false)
  if ($anyUnlocked) { $missingLock++ } else { $missingLock = 0 }
  foreach ($id in @($sessions.Keys)) {
    if ($ended -or ($missingLock -ge 5 -and -not $sessions[$id])) {
      if ($DryRun) { "would sign out session $id" } else { & logoff.exe $id }
    }
  }
  if ($known) { $had = [bool]$booking }
  if ($DryRun) { "booking: $(if ($booking) { $booking.apps -join ',' } else { 'none' }); server reachable: $known"; break }
  Start-Sleep 3
}
