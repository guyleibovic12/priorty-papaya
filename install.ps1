# Installs or updates the Priority bridge on Windows. ASCII only, for PowerShell 5.1.
param([string]$Url = '', [string]$Company = '')
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

function Update-Path {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') + ';' + $env:Path
}
function Test-Node {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { return $false }
  return [version]((node --version).TrimStart('v')) -ge [version]'22.9.0'
}

Update-Path
Write-Host 'Getting the latest code...'
git pull --ff-only
if ($LASTEXITCODE -ne 0) { Write-Warning 'Could not update. Continuing with the code already here.' }

if (-not (Test-Node)) {
  Write-Host 'Installing Node.js...'
  winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
  Update-Path
  if (-not (Test-Node)) { throw 'Node.js 22.9 or later is needed. Install it from https://nodejs.org and run the line again.' }
}

Write-Host 'Installing packages...'
npm.cmd ci --no-fund --no-audit
if ($LASTEXITCODE -ne 0) { throw 'npm could not install the packages.' }

$setup = @('scripts/setup.js')
if ($Url) { $setup += @('--url', $Url) }
if ($Company) { $setup += @('--company', $Company) }
node @setup
exit $LASTEXITCODE
