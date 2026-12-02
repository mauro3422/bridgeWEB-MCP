param(
  [ValidateSet("Auto", "ScheduledTask", "Startup")]
  [string]$InstallMode = "Auto",
  [ValidateSet("Stdio", "Http")]
  [string]$WatchdogMode = "Stdio",
  [string]$TaskName = "BridgeMCP Watchdog",
  [string]$ProjectRoot = "",
  [string]$WatchdogScript = "",
  [string]$StartupFileName = "BridgeMCP-Watchdog.cmd",
  [string]$HttpProfile = "bridge-local-http",
  [string]$HttpProfileDir = "",
  [string]$HttpTunnelBaseUrl = "http://127.0.0.1:8081",
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"
if ([string]::IsNullOrWhiteSpace($ProjectRoot)) {
  $ProjectRoot = Split-Path -Parent $PSScriptRoot
}
$ProjectRoot = (Resolve-Path -LiteralPath $ProjectRoot).Path

if ($WatchdogMode -eq "Http" -and [string]::IsNullOrWhiteSpace($HttpProfileDir)) {
  $modernProfileDir = Join-Path $env:USERPROFILE ".config\tunnel-client"
  $legacyProfileDir = Join-Path $env:APPDATA "tunnel-client"
  if (Test-Path -LiteralPath (Join-Path $modernProfileDir "$HttpProfile.yaml")) {
    $HttpProfileDir = $modernProfileDir
  }
  elseif (Test-Path -LiteralPath (Join-Path $legacyProfileDir "$HttpProfile.yaml")) {
    $HttpProfileDir = $legacyProfileDir
  }
  else {
    throw "Tunnel profile '$HttpProfile' was not found in the modern or legacy profile directories."
  }
}

if ([string]::IsNullOrWhiteSpace($WatchdogScript)) {
  if ($WatchdogMode -eq "Http") {
    $WatchdogScript = Join-Path $ProjectRoot "scripts\start-bridge-http-watchdog.ps1"
  }
  else {
    $WatchdogScript = Join-Path $ProjectRoot "scripts\start-bridge-watchdog.ps1"
  }
}

if (-not (Test-Path -LiteralPath $WatchdogScript)) {
  throw "Watchdog script not found: $WatchdogScript"
}

function Get-WatchdogArgumentString {
  if ($WatchdogMode -eq "Http") {
    return "-NoProfile -ExecutionPolicy Bypass -File `"$WatchdogScript`" -ProjectRoot `"$ProjectRoot`" -Profile `"$HttpProfile`" -TunnelProfileDir `"$HttpProfileDir`" -TunnelBaseUrl `"$HttpTunnelBaseUrl`""
  }

  return "-NoProfile -ExecutionPolicy Bypass -File `"$WatchdogScript`" -ProjectRoot `"$ProjectRoot`""
}

function Install-BridgeScheduledTask {
  $arguments = Get-WatchdogArgumentString
  $action = New-ScheduledTaskAction `
    -Execute "powershell.exe" `
    -Argument $arguments

  $currentUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
  $trigger = New-ScheduledTaskTrigger -AtLogOn -User $currentUser
  $principal = New-ScheduledTaskPrincipal -UserId $currentUser -LogonType Interactive -RunLevel Limited
  $settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -RestartCount 999 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -ExecutionTimeLimit (New-TimeSpan -Seconds 0) `
    -MultipleInstances IgnoreNew `
    -StartWhenAvailable

  if ($DryRun) {
    Write-Host "Dry run: would install scheduled task: $TaskName mode=$WatchdogMode"
    Write-Host "powershell.exe $arguments"
    return
  }

  Register-ScheduledTask `
    -TaskName $TaskName `
    -Action $action `
    -Trigger $trigger `
    -Principal $principal `
    -Settings $settings `
    -Description "Keeps the local OpenAI Secure MCP Tunnel bridge alive for ChatGPT. Mode: $WatchdogMode." `
    -Force | Out-Null

  Write-Host "Installed scheduled task: $TaskName mode=$WatchdogMode"
  Write-Host "Start now with: Start-ScheduledTask -TaskName '$TaskName'"
}

function Install-BridgeStartupCommand {
  $startupFolder = [Environment]::GetFolderPath("Startup")
  if ([string]::IsNullOrWhiteSpace($startupFolder)) {
    throw "Could not resolve the current user's Startup folder."
  }

  New-Item -ItemType Directory -Force -Path $startupFolder | Out-Null
  $startupCmd = Join-Path $startupFolder $StartupFileName
  $arguments = Get-WatchdogArgumentString

  $cmd = @"
@echo off
REM Starts the Bridge MCP watchdog at user logon without requiring admin rights.
REM Mode: $WatchdogMode
cd /d "$ProjectRoot"
start "BridgeMCP Watchdog ($WatchdogMode)" powershell.exe $arguments
"@

  if ($DryRun) {
    Write-Host "Dry run: would install no-admin Startup fallback: $startupCmd mode=$WatchdogMode"
    Write-Host $cmd
    return
  }

  Set-Content -LiteralPath $startupCmd -Value $cmd -Encoding ASCII

  Write-Host "Installed no-admin Startup fallback: $startupCmd mode=$WatchdogMode"
  Write-Host "It will start at the next user logon."
  Write-Host "Start now with: powershell.exe $arguments"
}

switch ($InstallMode) {
  "ScheduledTask" {
    Install-BridgeScheduledTask
  }
  "Startup" {
    Install-BridgeStartupCommand
  }
  "Auto" {
    try {
      Install-BridgeScheduledTask
    }
    catch {
      Write-Warning "Scheduled task install failed: $($_.Exception.Message)"
      Write-Warning "Falling back to the current user's Startup folder."
      Install-BridgeStartupCommand
    }
  }
}
