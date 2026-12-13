# Stepwise companion installer for Windows (PowerShell 5.1).
# Facts derived from companion/index.ts in this repo:
# config file: $env:STEPWISE_COMPANION_CONFIG, else the .config/stepwise/companion.json
# file under the user home folder (the companion builds it from the home folder on
# every OS, including Windows; it does not use APPDATA).
# port: $env:STEPWISE_COMPANION_PORT, else the config port, else 18923.
# The bundle needs the Bun runtime (it uses Bun.serve and Bun.spawn).
$ErrorActionPreference = 'Stop'

$Base = $env:STEPWISE_BASE
if ([string]::IsNullOrEmpty($Base)) {
    $Base = 'https://raw.githubusercontent.com/Michael-Obele/stepwise/main/static'
}
$Base = $Base.TrimEnd('/')

$BunCommand = Get-Command bun -ErrorAction SilentlyContinue
if ($null -eq $BunCommand) {
    Write-Host 'error: Bun was not found on PATH. The Stepwise companion needs the Bun runtime.'
    Write-Host 'Install Bun from https://bun.sh, then run this installer again.'
    exit 1
}
$BunPath = $BunCommand.Source

$LocalAppData = $env:LOCALAPPDATA
if ([string]::IsNullOrEmpty($LocalAppData)) {
    $LocalAppData = Join-Path $HOME 'AppData'
    $LocalAppData = Join-Path $LocalAppData 'Local'
}
$InstallDir = Join-Path $LocalAppData 'stepwise'

$ConfigDir = Join-Path $HOME '.config'
$ConfigDir = Join-Path $ConfigDir 'stepwise'
$ConfigFile = Join-Path $ConfigDir 'companion.json'
if (-not [string]::IsNullOrEmpty($env:STEPWISE_COMPANION_CONFIG)) {
    $ConfigFile = $env:STEPWISE_COMPANION_CONFIG
    $ConfigDir = Split-Path $ConfigFile -Parent
}

$Port = 18923
if (-not [string]::IsNullOrEmpty($env:STEPWISE_COMPANION_PORT)) {
    $ParsedPort = 0
    if ([int]::TryParse($env:STEPWISE_COMPANION_PORT, [ref]$ParsedPort) -and $ParsedPort -gt 0) {
        $Port = $ParsedPort
    }
}

New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
New-Item -ItemType Directory -Force -Path $ConfigDir | Out-Null

$BundlePath = Join-Path $InstallDir 'stepwise-companion.mjs'
$BundleUrl = $Base + '/downloads/stepwise-companion.mjs'
Write-Host ('Downloading the companion bundle from ' + $BundleUrl)
Invoke-WebRequest -UseBasicParsing -Uri $BundleUrl -OutFile $BundlePath

$Token = $null
if (Test-Path $ConfigFile) {
    Write-Host 'keeping your existing pairing token'
    try {
        $ExistingConfig = Get-Content -Raw -Path $ConfigFile | ConvertFrom-Json
        $Token = $ExistingConfig.token
    } catch {
        $Token = $null
    }
} else {
    $TokenBytes = New-Object byte[] 16
    $Rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $Rng.GetBytes($TokenBytes)
    } finally {
        $Rng.Dispose()
    }
    $Token = ([System.BitConverter]::ToString($TokenBytes) -replace '-', '').ToLowerInvariant()
    # allowedOrigins starts empty. Sites served from localhost, 127.0.0.1, or [::1] work with no config edit on a loopback bind; add deployed site addresses to allowedOrigins when the app is not on localhost.
    $ConfigObject = [ordered]@{ port = $Port; token = $Token; allowedOrigins = @() }
    $Json = $ConfigObject | ConvertTo-Json
    Set-Content -Path $ConfigFile -Value $Json -Encoding Ascii
    try {
        & icacls $ConfigFile '/inheritance:r' | Out-Null
        & icacls $ConfigFile '/grant' ($env:USERNAME + ':R') | Out-Null
        Write-Host 'Config file access was limited to your user account (icacls inheritance:r, grant read).'
    } catch {
        Write-Host ('Note: could not limit config file access automatically. Limit ' + $ConfigFile + ' to your user account only, for example with icacls ' + $ConfigFile + ' /inheritance:r /grant ' + $env:USERNAME + ':R.')
    }
}

$LauncherPath = Join-Path $InstallDir 'stepwise-companion.cmd'
$LauncherLines = @(
    '@echo off',
    'setlocal',
    ('if not defined STEPWISE_COMPANION_CONFIG set "STEPWISE_COMPANION_CONFIG=' + $ConfigFile + '"'),
    ('"' + $BunPath + '" "' + $BundlePath + '" %*')
)
Set-Content -Path $LauncherPath -Value $LauncherLines -Encoding Ascii

$UserPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if ([string]::IsNullOrEmpty($UserPath)) {
    $UserPath = ''
}
$PathParts = @($UserPath -split ';' | Where-Object { $_ -ne '' })
if ($PathParts -notcontains $InstallDir) {
    $NewUserPath = (@($PathParts) + $InstallDir) -join ';'
    [Environment]::SetEnvironmentVariable('Path', $NewUserPath, 'User')
    Write-Host ('Added ' + $InstallDir + ' to your user PATH. Open a new terminal to use it.')
} else {
    Write-Host ($InstallDir + ' is already on your user PATH.')
}

Write-Host ''
Write-Host 'Stepwise companion installed.'
Write-Host ('Bundle: ' + $BundlePath)
Write-Host ('Launcher: ' + $LauncherPath)
Write-Host ('Config: ' + $ConfigFile)
Write-Host ('Port: ' + $Port)
if ([string]::IsNullOrEmpty($Token)) {
    Write-Host 'Pairing token: could not be read from the existing config file. Open the config file to copy it.'
} else {
    Write-Host ('Pairing token: ' + $Token)
}
Write-Host 'Next steps:'
Write-Host '1. Run: stepwise-companion'
Write-Host '2. Open the Stepwise site in your browser.'
Write-Host '3. Open any lesson step that runs code, open its Companion section, paste the token above, set the port if your config uses a different one (default 18923), then choose Save token and Check connection.'
Write-Host 'Note: the companion answers browser origins listed under allowedOrigins in the config file, plus localhost-served origins by default (localhost, 127.0.0.1, [::1]) while allowedOrigins is empty on a loopback bind. If a step says origin-not-allowed, add the exact origin of the page you opened to allowedOrigins, save the config file, then restart the companion.'
Write-Host 'To uninstall: stop the companion, then delete the launcher, bundle folder, and config file printed above. On Windows, also remove the install folder from your user PATH.'
