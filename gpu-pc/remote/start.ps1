# Starts Isaac Sim without a window and opens it to one remote viewer for an hour, with a fresh password.
# NVIDIA's client library is not part of this repository (NVIDIA licence); pass its dist folder.
param([string]$Node = 'node', [string]$Library = 'C:\cbgpu-tools\webrtc-lib\package\dist', [string]$IsaacSim = 'C:\isaacsim')

function Test-Signal { [bool](Get-NetTCPConnection -LocalPort 49100 -State Listen -ErrorAction SilentlyContinue) }
if (-not (Test-Signal)) {
    $env:OMNI_KIT_ACCEPT_EULA = 'YES'
    Start-Process "$IsaacSim\isaac-sim.streaming.bat" -WorkingDirectory $IsaacSim -WindowStyle Hidden
    for ($i = 0; $i -lt 120 -and -not (Test-Signal); $i++) { Start-Sleep 5 }
}
if (-not (Test-Signal)) { throw 'Isaac Sim streaming did not start' }

$letters = 'abcdefghjkmnpqrstuvwxyz23456789'
$bytes = New-Object byte[] 10
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$env:CBGPU_REMOTE_PASSWORD = -join ($bytes | ForEach-Object { $letters[$_ % $letters.Length] })
"PASSWORD $env:CBGPU_REMOTE_PASSWORD"
& $Node "$PSScriptRoot\server.mjs" $Library
