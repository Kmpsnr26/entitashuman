param(
  [Parameter(Mandatory = $true)]
  [string]$InstallerPath
)

$ErrorActionPreference = 'Stop'
$installer = (Resolve-Path -LiteralPath $InstallerPath).Path
$installRoot = Join-Path $env:RUNNER_TEMP 'HumanALE-Installer-Smoke'

if (Test-Path -LiteralPath $installRoot) {
  Remove-Item -LiteralPath $installRoot -Recurse -Force
}

function Install-HumanALE {
  $process = Start-Process -FilePath $installer -ArgumentList @('/S', "/D=$installRoot") -PassThru -Wait -WindowStyle Hidden
  if ($process.ExitCode -ne 0) {
    throw "HumanALE NSIS installer exited with code $($process.ExitCode)."
  }
}

function Get-InstalledHumanALE {
  $application = Get-ChildItem -LiteralPath $installRoot -Filter '*.exe' -File |
    Where-Object { $_.Name -notmatch 'unins|crashpad|elevate' } |
    Sort-Object Length -Descending |
    Select-Object -First 1
  if (-not $application) {
    throw "Installed HumanALE executable is missing from $installRoot."
  }
  return $application
}

function Invoke-InstalledSmoke {
  $application = Get-InstalledHumanALE
  $process = Start-Process -FilePath $application.FullName -ArgumentList '--ci-smoke' -PassThru -Wait -WindowStyle Hidden
  if ($process.ExitCode -ne 0) {
    throw "Installed HumanALE runtime smoke exited with code $($process.ExitCode)."
  }
}

Install-HumanALE
if (-not (Get-InstalledHumanALE)) { throw 'HumanALE install check failed.' }
Invoke-InstalledSmoke
Write-Host 'HumanALE NSIS install and installed-runtime smoke passed.'

# Running the same installer over the existing stable appId exercises NSIS
# upgrade-in-place behavior without publishing an installer or touching a PC.
Install-HumanALE
if (-not (Get-InstalledHumanALE)) { throw 'HumanALE in-place update check failed.' }
Invoke-InstalledSmoke
Write-Host 'HumanALE NSIS in-place installer update smoke passed.'

