param(
  [Parameter(Mandatory = $true)]
  [string]$PreviousInstallerPath,

  [Parameter(Mandatory = $true)]
  [string]$PreviousVersion,

  [Parameter(Mandatory = $true)]
  [string]$InstallerPath,

  [Parameter(Mandatory = $true)]
  [string]$CurrentVersion
)

$ErrorActionPreference = 'Stop'
$previousInstaller = (Resolve-Path -LiteralPath $PreviousInstallerPath).Path
$installer = (Resolve-Path -LiteralPath $InstallerPath).Path
$installRoot = Join-Path $env:RUNNER_TEMP 'HumanALE-Installer-Smoke'

if (Test-Path -LiteralPath $installRoot) {
  Remove-Item -LiteralPath $installRoot -Recurse -Force
}

function Install-HumanALE([string]$packagePath) {
  $process = Start-Process -FilePath $packagePath -ArgumentList @('/S', "/D=$installRoot") -PassThru -Wait -WindowStyle Hidden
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

function Assert-InstalledVersion([string]$expectedVersion) {
  $manifestPath = Join-Path $installRoot 'resources\app\package.json'
  if (-not (Test-Path -LiteralPath $manifestPath)) {
    throw "Installed HumanALE package manifest is missing from $installRoot."
  }
  $installedVersion = (Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json).version
  if ($installedVersion -ne $expectedVersion) {
    throw "Expected installed HumanALE $expectedVersion, found $installedVersion."
  }
}

function Invoke-InstalledSmoke {
  $application = Get-InstalledHumanALE
  $process = Start-Process -FilePath $application.FullName -ArgumentList '--ci-smoke' -PassThru -Wait -WindowStyle Hidden
  if ($process.ExitCode -ne 0) {
    throw "Installed HumanALE runtime smoke exited with code $($process.ExitCode)."
  }
}

Install-HumanALE $previousInstaller
if (-not (Get-InstalledHumanALE)) { throw 'Previous HumanALE install check failed.' }
Assert-InstalledVersion $PreviousVersion
Invoke-InstalledSmoke
Write-Host "HumanALE $PreviousVersion NSIS install and runtime smoke passed."

# Install a newer package over the previous version using the stable appId.
Install-HumanALE $installer
if (-not (Get-InstalledHumanALE)) { throw 'HumanALE in-place update check failed.' }
Assert-InstalledVersion $CurrentVersion
Invoke-InstalledSmoke
Write-Host "HumanALE NSIS in-place update $PreviousVersion -> $CurrentVersion passed."
