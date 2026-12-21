param(
  [string]$ProjectRoot = ".",
  [string]$BridgeCodeRoot = "",
  [string]$Profile = "bridge-local-http",
  [string]$TunnelClient = ".\tools\tunnel-client\tunnel-client.exe",
  [string]$TunnelProfileDir = "",
  [string]$BridgeHost = "127.0.0.1",
  [int]$BridgePort = 3001,
  [string]$McpPath = "/mcp",
  [string]$TunnelBaseUrl = "http://127.0.0.1:8081",
  [string]$RestartRequestFile = ".bridge-restart-request",
  [string]$RestartAckFile = ".bridge-restart-ack",
  [int]$CheckIntervalSeconds = 5,
  [ValidateRange(2, 30)]
  [int]$ProbeTimeoutSeconds = 8,
  [ValidateRange(2, 12)]
  [int]$ConsecutiveFailureThreshold = 3,
  [ValidateRange(15, 600)]
  [int]$AliveReadinessGraceSeconds = 90,
  [ValidateRange(15, 900)]
  [int]$StartupReadinessGraceSeconds = 180,
  [ValidateRange(15, 600)]
  [int]$TunnelAliveReadinessGraceSeconds = 90,
  [int]$RestartDelaySeconds = 2,
  [int]$SessionIdleMs = 1800000,
  [int]$CapacityReclaimIdleMs = 15000,
  [int]$AnonymousTransportTtlMs = 60000,
  [int]$CleanupIntervalMs = 60000,
  [int]$MaxSessions = 64,
  [int]$MaxBodyBytes = 16777216,
  [switch]$Build,
  [switch]$NoTunnel,
  [switch]$Once,
  [switch]$DryRun,
  [switch]$AllowDuplicate,
  [int]$SoftSessionLimit = 16
)

$ErrorActionPreference = "Stop"

$processDiagnosticsPath = Join-Path $PSScriptRoot "bridge-process-diagnostics.ps1"
if (-not (Test-Path -LiteralPath $processDiagnosticsPath)) {
  throw "Bridge process diagnostics helper not found: $processDiagnosticsPath"
}
. $processDiagnosticsPath

$lifecycleModulePath = Join-Path $PSScriptRoot "bridge-watchdog-lifecycle.ps1"
if (-not (Test-Path -LiteralPath $lifecycleModulePath)) {
  throw "Bridge watchdog lifecycle helper not found: $lifecycleModulePath"
}
. $lifecycleModulePath

function Write-BridgeLog {
  param([string]$Message, [string]$Level = "info")
  $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
  Write-Host "[$timestamp] [bridge-http-watchdog] [$Level] $Message"
}

function Test-BridgeReadinessRecoveryDue {
  param([bool]$ProcessAlive, [int]$Failures, [int]$FailureAgeSeconds, [int]$FailureThreshold, [int]$GraceSeconds)
  # A dead child must be replaced promptly; a living child gets a sustained grace interval.
  return (-not $ProcessAlive -or ($Failures -ge $FailureThreshold -and $FailureAgeSeconds -ge $GraceSeconds))
}

function Get-BridgeReadinessGraceSeconds {
  param([bool]$HasBeenReady, [int]$AliveGraceSeconds, [int]$StartupGraceSeconds)
  if ($HasBeenReady) { return $AliveGraceSeconds }
  return $StartupGraceSeconds
}

function Test-HttpText {
  param([string]$Url, [string]$Expected)
  try {
    $value = Invoke-RestMethod -Uri $Url -TimeoutSec $ProbeTimeoutSeconds
    return [string]$value -eq $Expected
  }
  catch {
    return $false
  }
}

function Get-BridgeStatus {
  param([string]$BaseUrl)
  try {
    return Invoke-RestMethod -Uri "$BaseUrl/status" -TimeoutSec $ProbeTimeoutSeconds
  }
  catch {
    return $null
  }
}

function Get-ProcessCommandLine {
  param([int]$ProcessId)
  try {
    return [string](Get-CimInstance Win32_Process -Filter "ProcessId = $ProcessId" -ErrorAction Stop).CommandLine
  }
  catch {
    return ""
  }
}

function Get-ListenPid {
  param([int]$Port)
  try {
    $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
      Select-Object -First 1
    if ($conn) { return [int]$conn.OwningProcess }
  }
  catch {}
  return $null
}

function Get-ProcessStateFromPort {
  param([int]$Port, [string]$Name)
  $pidFromPort = Get-ListenPid -Port $Port
  if (-not $pidFromPort) { return $null }
  try {
    $proc = Get-Process -Id $pidFromPort -ErrorAction Stop
    return [pscustomobject]@{ Process = $proc; Managed = $false; Name = $Name; Port = $Port }
  }
  catch {
    return $null
  }
}

function Get-Sha256Hex {
  param([string]$Text)

  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($Text)
    $hash = $sha.ComputeHash($bytes)
    return -join ($hash | ForEach-Object { $_.ToString("x2") })
  }
  finally {
    $sha.Dispose()
  }
}

function Get-CommandLineParamValue {
  param([string]$CommandLine, [string]$Name)

  $pattern = "(?i)(?:^|\s)-$([regex]::Escape($Name))\s+(?:`"([^`"]+)`"|'([^']+)'|([^\s]+))"
  $match = [regex]::Match($CommandLine, $pattern)
  if (-not $match.Success) { return $null }

  foreach ($index in 1..3) {
    if ($match.Groups[$index].Success) { return $match.Groups[$index].Value }
  }

  return $null
}

function Test-WatchdogProcessCommandLine {
  param([string]$CommandLine)
  if ([string]::IsNullOrWhiteSpace($CommandLine)) { return $false }

  $executable = '(?i)^(?:"[^"]*(?:powershell|pwsh)(?:\.exe)?"|[^\s"]*(?:powershell|pwsh)(?:\.exe)?)'
  $hostOptions = '(?:\s+(?:-(?:NoLogo|NoProfile|NonInteractive|Mta|Sta)|-(?:ExecutionPolicy|WindowStyle|InputFormat|OutputFormat|Version|ConfigurationName)\s+(?:"[^"]*"|''[^'']*''|\S+)))*'
  $scriptToken = '(?:"(?:[^"]*[\\/])?start-bridge-http-watchdog\.ps1"|''(?:[^'']*[\\/])?start-bridge-http-watchdog\.ps1''|(?:[^\s"'']*[\\/])?start-bridge-http-watchdog\.ps1)(?=\s|$)'

  if ($CommandLine -match ($executable + $hostOptions + '\s+-File\s+' + $scriptToken)) { return $true }
  return ($CommandLine -match ($executable + $hostOptions + '\s+-Command\s+"?\s*(?:&|\.)\s+' + $scriptToken))
}

function Assert-NoDuplicateWatchdog {
  if ($AllowDuplicate -or $NoTunnel -or $Once) { return }

  $candidates = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object {
      $_.ProcessId -ne $PID -and
      $_.Name -match "^(?:powershell|pwsh)\.exe$" -and
      (Test-WatchdogProcessCommandLine -CommandLine ([string]$_.CommandLine))
    }

  foreach ($candidate in $candidates) {
    $cmd = [string]$candidate.CommandLine
    if ($cmd -match "(?i)(?:^|\s)-(?:NoTunnel|Once|DryRun|AllowDuplicate)(?:\s|$)") { continue }

    $candidateBridgePort = Get-CommandLineParamValue -CommandLine $cmd -Name "BridgePort"
    if ($candidateBridgePort -and [int]$candidateBridgePort -ne $BridgePort) { continue }
    if (-not $candidateBridgePort -and $BridgePort -ne 3001) { continue }

    $candidateProfile = Get-CommandLineParamValue -CommandLine $cmd -Name "Profile"
    if ($candidateProfile -and $candidateProfile -ne $Profile) { continue }

    $candidateTunnelBaseUrl = Get-CommandLineParamValue -CommandLine $cmd -Name "TunnelBaseUrl"
    if ($candidateTunnelBaseUrl -and $candidateTunnelBaseUrl -ne $TunnelBaseUrl) { continue }

    throw "Another bridge HTTP watchdog appears to be running for this production profile: pid=$($candidate.ProcessId) command=$cmd"
  }
}

function Enter-BridgeWatchdogSingleton {
  if ($AllowDuplicate) {
    Write-BridgeLog "AllowDuplicate was set; singleton protection is disabled" "warn"
    return $null
  }

  Assert-NoDuplicateWatchdog

  $identity = "project=$ProjectRoot|profile=$Profile|bridge=$BridgeHost`:$BridgePort|tunnel=$TunnelBaseUrl|notunnel=$NoTunnel"
  $hash = Get-Sha256Hex -Text $identity
  $mutexName = "Local\BridgeMCPHttpWatchdog-$($hash.Substring(0, 32))"
  $createdNew = $false
  $mutex = New-Object System.Threading.Mutex($true, $mutexName, [ref]$createdNew)

  if (-not $createdNew) {
    $acquired = $false
    try {
      $acquired = $mutex.WaitOne(0)
    }
    catch [System.Threading.AbandonedMutexException] {
      $acquired = $true
      Write-BridgeLog "Recovered abandoned watchdog singleton lock: $mutexName" "warn"
    }

    if (-not $acquired) {
      $mutex.Dispose()
      throw "Another bridge HTTP watchdog already holds singleton lock: $mutexName identity=$identity"
    }
  }

  Write-BridgeLog "Acquired watchdog singleton lock: $mutexName"
  return $mutex
}

function Stop-ProcessState {
  param(
    [object]$State,
    [string]$Name,
    [switch]$ForceExternal,
    [string]$Trigger = "watchdog-stop",
    [string]$RecoveryAction = "stop",
    [string]$RecoveryId = ""
  )
  if ($null -eq $State) { return }
  if ($null -eq $State.Process) { return }

  $proc = $State.Process
  try {
    $proc.Refresh()
    if ($proc.HasExited) { return }
  }
  catch { return }

  if (-not $State.Managed -and -not $ForceExternal) {
    Write-BridgeLog "Leaving externally-started $Name pid=$($proc.Id) running"
    return
  }

  $stopRequestedAtUtc = (Get-Date).ToUniversalTime().ToString("o")
  $component = if ($Name -match "(?i)tunnel") { "tunnel-client" } else { "bridge-http" }
  $terminationConfirmed = $false
  Write-BridgeLog "Stopping $Name pid=$($proc.Id) managed=$($State.Managed)"
  try {
    Stop-Process -Id $proc.Id -Force -ErrorAction Stop
    $proc.WaitForExit(5000) | Out-Null
    $proc.Refresh()
    $terminationConfirmed = [bool]$proc.HasExited
  }
  catch {
    Write-BridgeLog "Failed to stop $Name pid=$($proc.Id): $($_.Exception.Message)" "warn"
  }
  Write-BridgeWatchdogLifecycleEvent -Component $component -EventType "process-stop" -Process $proc -Port ([int]$State.Port) -Trigger $Trigger -RecoveryAction $RecoveryAction -RecoveryId $RecoveryId -StopRequestedAtUtc $stopRequestedAtUtc -TerminationConfirmed $terminationConfirmed
}

function Stop-PortOwner {
  param(
    [int]$Port,
    [string]$Name,
    [string]$ExpectedCommandPattern,
    [string]$Trigger = "verified-listener-replacement",
    [string]$RecoveryAction = "replace-listener",
    [string]$RecoveryId = ""
  )
  $pidFromPort = Get-ListenPid -Port $Port
  if (-not $pidFromPort) { return }

  $commandLine = Get-ProcessCommandLine -ProcessId $pidFromPort
  # Windows can briefly report a listener after its managed process exited.
  if (-not $commandLine) {
    foreach ($attempt in 1..5) {
      Start-Sleep -Milliseconds 300
      $currentOwner = Get-ListenPid -Port $Port
      if (-not $currentOwner) { return }
      if ($currentOwner -ne $pidFromPort) { break }
    }
  }
  if (-not $ExpectedCommandPattern -or -not $commandLine -or $commandLine -notmatch $ExpectedCommandPattern) {
    throw "Refusing to stop unknown $Name listener pid=$pidFromPort port=$Port command=$commandLine"
  }

  $process = Get-Process -Id $pidFromPort -ErrorAction SilentlyContinue
  $stopRequestedAtUtc = (Get-Date).ToUniversalTime().ToString("o")
  $component = if ($Name -match "(?i)tunnel") { "tunnel-client" } else { "bridge-http" }
  $terminationConfirmed = $false
  Write-BridgeLog "Stopping verified $Name listener pid=$pidFromPort port=$Port"
  try {
    Stop-Process -Id $pidFromPort -Force -ErrorAction Stop
    if ($process) {
      $process.WaitForExit(5000) | Out-Null
      $process.Refresh()
      $terminationConfirmed = [bool]$process.HasExited
    }
    Start-Sleep -Milliseconds 500
  }
  catch {
    Write-BridgeLog "Failed to stop $Name listener pid=$pidFromPort port=${Port}: $($_.Exception.Message)" "warn"
    throw
  }
  Write-BridgeWatchdogLifecycleEvent -Component $component -EventType "process-stop" -Process $process -Port $Port -Trigger $Trigger -RecoveryAction $RecoveryAction -RecoveryId $RecoveryId -StopRequestedAtUtc $stopRequestedAtUtc -TerminationConfirmed $terminationConfirmed
}

function Start-BridgeHttp {
  param(
    [string]$Trigger = "watchdog-start",
    [string]$RecoveryAction = "start-http",
    [string]$RecoveryId = ""
  )

  $readyUrl = "http://$BridgeHost`:$BridgePort/readyz"
  if (Test-HttpText -Url $readyUrl -Expected "ready") {
    $status = Get-BridgeStatus -BaseUrl "http://$BridgeHost`:$BridgePort"
    if (-not $status -or [string]$status.server.name -ne "bridge-mcp" -or [string]$status.server.version -ne $expectedServerVersion -or [int]$status.port -ne $BridgePort -or [string]$status.transport -ne "streamable-http-dual-era") {
      throw "Port $BridgePort reports ready but does not identify as the expected bridge-mcp service."
    }

    $state = Get-ProcessStateFromPort -Port $BridgePort -Name "bridge HTTP"
    if ($state) {
      $commandLine = Get-ProcessCommandLine -ProcessId $state.Process.Id
      if (-not $commandLine -or $commandLine -notmatch $bridgeCommandPattern) {
        throw "Bridge endpoint identity matched, but process identity did not: pid=$($state.Process.Id) command=$commandLine"
      }
      Write-BridgeLog "Bridge HTTP already ready on port $BridgePort pid=$($state.Process.Id); adopting verified process"
      Write-BridgeWatchdogLifecycleEvent -Component "bridge-http" -EventType "process-adopted" -Process $state.Process -Port $BridgePort -Trigger $Trigger -RecoveryAction $RecoveryAction -RecoveryId $RecoveryId
      return $state
    }
    throw "Bridge HTTP reports ready on port $BridgePort, but its owner pid is unavailable."
  }

  $existingPid = Get-ListenPid -Port $BridgePort
  if ($existingPid) {
    if ($DryRun) {
      Write-BridgeLog "Dry run: would replace non-ready Bridge HTTP listener pid=$existingPid port=$BridgePort"
      return $null
    }
    Write-BridgeLog "Bridge HTTP port $BridgePort is occupied but not ready; replacing pid=$existingPid" "warn"
    Stop-PortOwner -Port $BridgePort -Name "bridge HTTP" -ExpectedCommandPattern $bridgeCommandPattern
  }

  if ($DryRun) {
    Write-BridgeLog "Dry run: would start bridge HTTP server on http://$BridgeHost`:$BridgePort$McpPath"
    return $null
  }

  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = "node"
  $psi.Arguments = '"' + $bridgeHttpScript + '"'
  $psi.WorkingDirectory = $ProjectRoot
  $psi.UseShellExecute = $false
  $psi.RedirectStandardOutput = $false
  $psi.RedirectStandardError = $false
  $psi.Environment["BRIDGE_MCP_HTTP_HOST"] = $BridgeHost
  $psi.Environment["BRIDGE_MCP_HTTP_PORT"] = [string]$BridgePort
  $psi.Environment["BRIDGE_MCP_HTTP_PATH"] = $McpPath
  $psi.Environment["BRIDGE_MCP_CODE_ROOT"] = $BridgeCodeRoot
  $psi.Environment["BRIDGE_MCP_PROJECT_ROOT"] = $ProjectRoot
  $psi.Environment["BRIDGE_MCP_HTTP_SESSION_IDLE_MS"] = [string]$SessionIdleMs
  $psi.Environment["BRIDGE_MCP_HTTP_SOFT_SESSION_LIMIT"] = [string]$SoftSessionLimit
  $psi.Environment["BRIDGE_MCP_HTTP_CAPACITY_RECLAIM_IDLE_MS"] = [string]$CapacityReclaimIdleMs
  $psi.Environment["BRIDGE_MCP_HTTP_ANON_TTL_MS"] = [string]$AnonymousTransportTtlMs
  $psi.Environment["BRIDGE_MCP_HTTP_CLEANUP_INTERVAL_MS"] = [string]$CleanupIntervalMs
  $psi.Environment["BRIDGE_MCP_HTTP_MAX_SESSIONS"] = [string]$MaxSessions
  $psi.Environment["BRIDGE_MCP_HTTP_MAX_BODY_BYTES"] = [string]$MaxBodyBytes
  # Match the Windows system trust store used by the browser and PowerShell.
  # This adds system roots while retaining normal TLS certificate validation.
  $psi.Environment["NODE_USE_SYSTEM_CA"] = "1"
  # The watchdog can outlive changes made to the user's environment block.
  # Refresh optional secrets from the user-scoped environment before spawning
  # the HTTP child, without persisting or logging their values.
  $robloxOpenCloudApiKey = [Environment]::GetEnvironmentVariable("ROBLOX_OPEN_CLOUD_API_KEY", "User")
  if (-not [string]::IsNullOrWhiteSpace($robloxOpenCloudApiKey)) {
    $psi.Environment["ROBLOX_OPEN_CLOUD_API_KEY"] = $robloxOpenCloudApiKey
  }

  $process = [System.Diagnostics.Process]::Start($psi)
  Write-BridgeLog "Started bridge HTTP pid=$($process.Id)"
  $state = [pscustomobject]@{ Process = $process; Managed = $true; Name = "bridge HTTP"; Port = $BridgePort }
  Write-BridgeWatchdogLifecycleEvent -Component "bridge-http" -EventType "process-started" -Process $process -Port $BridgePort -Trigger $Trigger -RecoveryAction $RecoveryAction -RecoveryId $RecoveryId
  return $state
}

function Start-TunnelClient {
  param(
    [string]$Trigger = "watchdog-start",
    [string]$RecoveryAction = "start-tunnel",
    [string]$RecoveryId = ""
  )

  if ($NoTunnel) { return $null }

  $tunnelUri = [Uri]$TunnelBaseUrl
  $tunnelPort = $tunnelUri.Port
  if (Test-HttpText -Url "$TunnelBaseUrl/readyz" -Expected "ready") {
    $state = Get-ProcessStateFromPort -Port $tunnelPort -Name "tunnel-client"
    if ($state) {
      $commandLine = Get-ProcessCommandLine -ProcessId $state.Process.Id
      if ($state.Process.Name -notlike "tunnel-client*" -or -not $commandLine -or $commandLine -notmatch $tunnelCommandPattern) {
        throw "Tunnel admin endpoint is ready, but process identity did not match: pid=$($state.Process.Id) command=$commandLine"
      }
      Write-BridgeLog "Tunnel already ready on port $tunnelPort pid=$($state.Process.Id); adopting verified process"
      Write-BridgeWatchdogLifecycleEvent -Component "tunnel-client" -EventType "process-adopted" -Process $state.Process -Port $tunnelPort -Trigger $Trigger -RecoveryAction $RecoveryAction -RecoveryId $RecoveryId
      return $state
    }
    throw "Tunnel reports ready on port $tunnelPort, but its owner pid is unavailable."
  }

  $existingPid = Get-ListenPid -Port $tunnelPort
  if ($existingPid) {
    if ($DryRun) {
      Write-BridgeLog "Dry run: would replace non-ready tunnel listener pid=$existingPid port=$tunnelPort"
      return $null
    }
    Write-BridgeLog "Tunnel admin port $tunnelPort is occupied but not ready; replacing pid=$existingPid" "warn"
    Stop-PortOwner -Port $tunnelPort -Name "tunnel-client" -ExpectedCommandPattern $tunnelCommandPattern
  }

  if ($DryRun) {
    Write-BridgeLog "Dry run: would start tunnel-client run --profile $Profile --profile-dir $TunnelProfileDir"
    return $null
  }

  if (-not (Test-Path -LiteralPath $TunnelClient)) {
    throw "tunnel-client not found: $TunnelClient"
  }

  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $TunnelClient
  $psi.Arguments = "run --profile `"$Profile`" --profile-dir `"$TunnelProfileDir`""
  $psi.WorkingDirectory = $ProjectRoot
  $psi.UseShellExecute = $false
  $psi.RedirectStandardOutput = $false
  $psi.RedirectStandardError = $false

  $controlPlaneApiKey = [Environment]::GetEnvironmentVariable("CONTROL_PLANE_API_KEY", "User")
  if (-not [string]::IsNullOrWhiteSpace($controlPlaneApiKey)) {
    $psi.Environment["CONTROL_PLANE_API_KEY"] = $controlPlaneApiKey
  }

  $process = [System.Diagnostics.Process]::Start($psi)
  Write-BridgeLog "Started tunnel-client profile=$Profile pid=$($process.Id)"
  $state = [pscustomobject]@{ Process = $process; Managed = $true; Name = "tunnel-client"; Port = $tunnelPort }
  Write-BridgeWatchdogLifecycleEvent -Component "tunnel-client" -EventType "process-started" -Process $process -Port $tunnelPort -Trigger $Trigger -RecoveryAction $RecoveryAction -RecoveryId $RecoveryId
  return $state
}

function Write-RestartAck {
  param([object]$Request, [string]$Action, [object]$Evidence = $null)

  $ackPath = Join-Path $ProjectRoot $RestartAckFile
  $ack = [ordered]@{
    id = if ($Request -and $Request.id) { $Request.id } else { [guid]::NewGuid().ToString() }
    action = $Action
    acknowledgedAt = (Get-Date).ToUniversalTime().ToString("o")
    watchdogPid = $PID
    profile = $Profile
    bridgeBaseUrl = "http://$BridgeHost`:$BridgePort"
    tunnelBaseUrl = $TunnelBaseUrl
    request = $Request
    evidence = $Evidence
  }

  $ackJson = $ack | ConvertTo-Json -Depth 10
  $tempPath = "$ackPath.$PID.$([guid]::NewGuid().ToString('N')).tmp"
  try {
    [System.IO.File]::WriteAllText($tempPath, $ackJson, [System.Text.UTF8Encoding]::new($false))
    $tempText = [System.IO.File]::ReadAllText($tempPath, [System.Text.Encoding]::UTF8)
    $tempAck = $tempText | ConvertFrom-Json -ErrorAction Stop
    if (-not $tempAck.id -or -not $tempAck.action -or -not $tempAck.acknowledgedAt) {
      throw "restart ack validation failed before publish"
    }

    Move-Item -LiteralPath $tempPath -Destination $ackPath -Force

    $publishedText = [System.IO.File]::ReadAllText($ackPath, [System.Text.Encoding]::UTF8)
    if ([string]::IsNullOrWhiteSpace($publishedText)) {
      throw "restart ack publish produced an empty file"
    }
    $publishedAck = $publishedText | ConvertFrom-Json -ErrorAction Stop
    if ($publishedAck.id -ne $ack.id -or $publishedAck.action -ne $Action) {
      throw "restart ack readback did not match the published acknowledgement"
    }
  }
  finally {
    Remove-Item -LiteralPath $tempPath -Force -ErrorAction SilentlyContinue
  }
}

function Get-BridgeProcessStallCheckpoint {
  param([object]$State)
  if (-not $env:BRIDGE_MCP_HTTP_STALL_CHECKPOINT_DIR -or -not $State -or -not $State.Process) { return $null }
  try {
    $process = $State.Process
    return Read-BridgeStallCheckpoint -Directory $env:BRIDGE_MCP_HTTP_STALL_CHECKPOINT_DIR -ProcessId $process.Id -ProcessStartedAtUtc $process.StartTime.ToUniversalTime()
  }
  catch { return $null }
}

function Save-BridgeStallRecoveryEvidence {
  param([string]$RecoveryId, [object]$Evidence)
  if (-not $env:BRIDGE_MCP_HTTP_STALL_CHECKPOINT_DIR -or $RecoveryId -notmatch '^[0-9a-f]{32}$') { return }
  try {
    $target = Join-Path $env:BRIDGE_MCP_HTTP_STALL_CHECKPOINT_DIR "bridge-recovery-$RecoveryId.json"
    $entry = [ordered]@{
      schemaVersion = 1; recoveryId = $RecoveryId
      observedAt = $Evidence.observedAt; reason = $Evidence.recoveryReason
      readinessFailures = $Evidence.readinessFailures; processAlive = $Evidence.processAlive
      runtimeCheckpointAtFirstFailure = $Evidence.runtimeCheckpointAtFirstFailure
      runtimeCheckpointBeforeRecovery = $Evidence.runtimeCheckpointBeforeRecovery
    }
    [IO.File]::WriteAllText("$target.tmp", ($entry | ConvertTo-Json -Depth 8), [Text.UTF8Encoding]::new($false))
    Move-Item -LiteralPath "$target.tmp" -Destination $target -ErrorAction Stop
  }
  catch { Write-BridgeLog "Local stall evidence could not be archived; recovery continues." "warn" }
}

function Get-BridgeRecoveryEvidence {
  param(
    [int]$ReadinessFailures,
    [bool]$ProcessAlive,
    [int]$ProcessId = 0,
    [object]$ProcessExitCode = $null,
    [object]$ProcessState = $null,
    [string]$RecoveryReason = "unknown",
    [int]$ReadinessFailureAgeSeconds = 0,
    [int]$AliveGraceSeconds = 0,
    [bool]$StartupPhase = $false,
    [object]$FirstFailureCheckpoint = $null
  )

  # Capture process evidence outside the Bridge HTTP event loop before probing
  # /status. A wedged event loop can make /status unavailable even while the
  # process is alive, so recovery evidence must not depend on that endpoint.
  $processDiagnostics = if ($ProcessId -gt 0) {
    Get-BridgeProcessDiagnostics -ProcessId $ProcessId -Port $BridgePort -SampleMilliseconds 250
  }
  else {
    [ordered]@{
      observedAt = (Get-Date).ToUniversalTime().ToString("o")
      processId = $null
      available = $false
      reason = "process-id-unavailable"
      port = $BridgePort
    }
  }

  $lastRuntimeCheckpoint = Get-BridgeProcessStallCheckpoint -State $ProcessState
  $statusSnapshot = $null
  $statusError = $null
  try {
    $status = Invoke-RestMethod -Uri "http://$BridgeHost`:$BridgePort/status" -TimeoutSec 2
    $statusSnapshot = [ordered]@{
      server = $status.server
      ready = $status.ready
      closing = $status.closing
      pid = $status.pid
      runtimeBootId = $status.runtimeBootId
      uptimeSeconds = $status.uptimeSeconds
      sessions = $status.sessions
      activeSessions = $status.activeSessions
      idleSessions = $status.idleSessions
      transportsCreating = $status.transportsCreating
      sessionLifecycle = $status.sessionLifecycle
      runtimeDiagnostics = $status.runtimeDiagnostics
      limits = $status.limits
    }
  }
  catch {
    $statusError = $_.Exception.Message
  }

  return [ordered]@{
    observedAt = (Get-Date).ToUniversalTime().ToString("o")
    readinessFailures = $ReadinessFailures
    threshold = $ConsecutiveFailureThreshold
    readinessFailureAgeSeconds = $ReadinessFailureAgeSeconds
    aliveReadinessGraceSeconds = $AliveGraceSeconds
    readinessGracePhase = if ($StartupPhase) { "startup" } else { "alive" }
    processAlive = $ProcessAlive
    processExitCode = $ProcessExitCode
    recoveryReason = $RecoveryReason
    processLifecycle = Get-BridgeWatchdogProcessSnapshot -Process $(if ($ProcessState) { $ProcessState.Process } else { $null }) -Trigger $RecoveryReason -ReadinessFailures $ReadinessFailures
    processDiagnostics = $processDiagnostics
    runtimeCheckpointAtFirstFailure = $FirstFailureCheckpoint
    runtimeCheckpointBeforeRecovery = $lastRuntimeCheckpoint
    status = $statusSnapshot
    statusError = $statusError
  }
}

function Read-RestartRequest {
  $requestPath = Join-Path $ProjectRoot $RestartRequestFile
  if (-not (Test-Path -LiteralPath $requestPath)) { return $null }

  try {
    $request = Get-Content -LiteralPath $requestPath -Raw | ConvertFrom-Json
  }
  catch {
    $request = [pscustomobject]@{ id = [guid]::NewGuid().ToString(); parseError = $_.Exception.Message }
  }

  if (-not $DryRun) {
    Remove-Item -LiteralPath $requestPath -Force -ErrorAction SilentlyContinue
  }
  return $request
}

Set-Location -LiteralPath $ProjectRoot
$ProjectRoot = (Get-Location).Path
if ([string]::IsNullOrWhiteSpace($BridgeCodeRoot)) {
  $BridgeCodeRoot = $ProjectRoot
}
elseif (-not [System.IO.Path]::IsPathRooted($BridgeCodeRoot)) {
  $BridgeCodeRoot = Join-Path $ProjectRoot $BridgeCodeRoot
}
$BridgeCodeRoot = (Resolve-Path -LiteralPath $BridgeCodeRoot).Path
$bridgeHttpScript = Join-Path $BridgeCodeRoot "dist\http.js"
if (-not (Test-Path -LiteralPath $bridgeHttpScript)) {
  throw "Bridge HTTP entrypoint not found: $bridgeHttpScript"
}
if (-not (Test-Path -LiteralPath (Join-Path $BridgeCodeRoot "package.json"))) {
  throw "Bridge code package.json not found under BridgeCodeRoot: $BridgeCodeRoot"
}
if (-not [System.IO.Path]::IsPathRooted($TunnelClient)) {
  $TunnelClient = Join-Path $ProjectRoot $TunnelClient
}
if ([string]::IsNullOrWhiteSpace($TunnelProfileDir)) {
  $modernProfileDir = Join-Path $env:USERPROFILE ".config\tunnel-client"
  $legacyProfileDir = Join-Path $env:APPDATA "tunnel-client"
  $profileFileName = "$Profile.yaml"
  if (Test-Path -LiteralPath (Join-Path $modernProfileDir $profileFileName)) {
    $TunnelProfileDir = $modernProfileDir
  }
  elseif (Test-Path -LiteralPath (Join-Path $legacyProfileDir $profileFileName)) {
    $TunnelProfileDir = $legacyProfileDir
  }
  else {
    throw "Tunnel profile '$Profile' was not found in '$modernProfileDir' or '$legacyProfileDir'."
  }
}
$TunnelProfileDir = [System.IO.Path]::GetFullPath($TunnelProfileDir)
if (-not $NoTunnel -and -not (Test-Path -LiteralPath (Join-Path $TunnelProfileDir "$Profile.yaml"))) {
  throw "Tunnel profile '$Profile' was not found in profile directory: $TunnelProfileDir"
}
$bridgeBaseUrl = "http://$BridgeHost`:$BridgePort"
$expectedServerVersion = [string](Get-Content -LiteralPath (Join-Path $BridgeCodeRoot "package.json") -Raw | ConvertFrom-Json).version
$bridgeCommandPattern = '(?i)(?:^|\s)(?:"(?:[^"\r\n]*[\\/])?node(?:\.exe)?"|(?:[^\s]*[\\/])?node(?:\.exe)?)(?:\s+).*?(?:dist[\\/]http\.js|src[\\/]http\.ts)"?(?:\s|$)'
$escapedProfile = [regex]::Escape($Profile)
$profileTokenPattern = '(?:"' + $escapedProfile + '"|''' + $escapedProfile + '''|' + $escapedProfile + ')'
$tunnelCommandPattern = '(?i)tunnel-client(?:\.exe)?.*\brun\b.*--profile\s+' + $profileTokenPattern + '(?:\s|$)'

Write-BridgeLog "ProjectRoot=$ProjectRoot"
Write-BridgeLog "BridgeCodeRoot=$BridgeCodeRoot"
Write-BridgeLog "Bridge HTTP entrypoint=$bridgeHttpScript expectedVersion=$expectedServerVersion"
Write-BridgeLog "Bridge HTTP=$bridgeBaseUrl$McpPath"
Write-BridgeLog "Tunnel profile=$Profile profileDir=$TunnelProfileDir admin=$TunnelBaseUrl"
Write-BridgeLog "Session limits: max=$MaxSessions soft=$SoftSessionLimit idleMs=$SessionIdleMs reclaimIdleMs=$CapacityReclaimIdleMs anonymousTtlMs=$AnonymousTransportTtlMs cleanupMs=$CleanupIntervalMs maxBodyBytes=$MaxBodyBytes"
Write-BridgeLog "Readiness policy: probeTimeoutSeconds=$ProbeTimeoutSeconds failureThreshold=$ConsecutiveFailureThreshold aliveGraceSeconds=$AliveReadinessGraceSeconds startupGraceSeconds=$StartupReadinessGraceSeconds checkIntervalSeconds=$CheckIntervalSeconds"
Write-BridgeLog "Restart request file=$(Join-Path $ProjectRoot $RestartRequestFile)"

$bridgeProcess = $null
$tunnelProcess = $null
$watchdogMutex = $null
$bridgeReadinessFailures = 0
$bridgeReadinessFailureStartedAt = $null
$bridgeHasBeenReady = $false
$tunnelReadinessFailures = 0
$tunnelReadinessFailureStartedAt = $null

try {
  $watchdogMutex = Enter-BridgeWatchdogSingleton

  if ($Build -and -not $DryRun) {
    Write-BridgeLog "Running npm run build under BridgeCodeRoot=$BridgeCodeRoot"
    Push-Location -LiteralPath $BridgeCodeRoot
    try {
      npm run build
      $buildExitCode = $LASTEXITCODE
    }
    finally {
      Pop-Location
    }
    if ($buildExitCode -ne 0) { throw "npm run build failed with exit code $buildExitCode" }
  }

  $bridgeProcess = Start-BridgeHttp
  Start-Sleep -Seconds 1
  $tunnelProcess = Start-TunnelClient

  do {
    $bridgeReady = Test-HttpText -Url "$bridgeBaseUrl/readyz" -Expected "ready"
    $tunnelReady = if ($NoTunnel) { $true } else { Test-HttpText -Url "$TunnelBaseUrl/readyz" -Expected "ready" }
    if ($bridgeReady) {
      $bridgeHasBeenReady = $true
      $bridgeReadinessFailures = 0
      $bridgeReadinessFailureStartedAt = $null
    }
    else {
      $bridgeReadinessFailures += 1
      if (-not $bridgeReadinessFailureStartedAt) {
        $bridgeReadinessFailureStartedAt = Get-Date
        $bridgeFirstFailureCheckpoint = Get-BridgeProcessStallCheckpoint -State $bridgeProcess
      }
    }
    if ($tunnelReady) {
      $tunnelReadinessFailures = 0
      $tunnelReadinessFailureStartedAt = $null
    }
    else {
      $tunnelReadinessFailures += 1
      if (-not $tunnelReadinessFailureStartedAt) { $tunnelReadinessFailureStartedAt = Get-Date }
    }

    $bridgeProcessAlive = $false
    if ($bridgeProcess -and $bridgeProcess.Process) {
      try {
        $bridgeProcess.Process.Refresh()
        $bridgeProcessAlive = -not $bridgeProcess.Process.HasExited
      }
      catch {}
    }
    $tunnelProcessAlive = $NoTunnel
    if (-not $NoTunnel -and $tunnelProcess -and $tunnelProcess.Process) {
      try {
        $tunnelProcess.Process.Refresh()
        $tunnelProcessAlive = -not $tunnelProcess.Process.HasExited
      }
      catch {}
    }

    $request = Read-RestartRequest

    if ($DryRun) {
      if ($request) {
        Write-BridgeLog "Dry run: would honor restart request id=$($request.id) mode=$(if ($request.mode) { $request.mode } else { 'http' })"
      }
      elseif (-not $bridgeReady) {
        Write-BridgeLog "Dry run: would evaluate Bridge recovery; readinessFailures=$bridgeReadinessFailures processAlive=$bridgeProcessAlive"
      }
      elseif (-not $tunnelReady) {
        Write-BridgeLog "Dry run: would evaluate tunnel recovery; readinessFailures=$tunnelReadinessFailures processAlive=$tunnelProcessAlive"
      }

      if ($Once) { break }
      Start-Sleep -Seconds $CheckIntervalSeconds
      continue
    }

    if ($request) {
      $mode = if ($request.mode) { [string]$request.mode } else { "http" }
      $restartRecoveryId = [guid]::NewGuid().ToString("N")
      Write-BridgeLog "Restart requested id=$($request.id) mode=$mode reason=$($request.reason)"

      if ($mode -eq "http" -or $mode -eq "full") {
        Stop-ProcessState -State $bridgeProcess -Name "bridge HTTP" -ForceExternal -Trigger "explicit-restart" -RecoveryAction "restart-http" -RecoveryId $restartRecoveryId
        Stop-PortOwner -Port $BridgePort -Name "bridge HTTP" -ExpectedCommandPattern $bridgeCommandPattern -Trigger "explicit-restart" -RecoveryAction "restart-http" -RecoveryId $restartRecoveryId
        Start-Sleep -Seconds $RestartDelaySeconds
        $bridgeProcess = Start-BridgeHttp -Trigger "explicit-restart" -RecoveryAction "restart-http" -RecoveryId $restartRecoveryId
        $bridgeHasBeenReady = $false
      }

      if (($mode -eq "tunnel" -or $mode -eq "full") -and -not $NoTunnel) {
        $tunnelPort = ([Uri]$TunnelBaseUrl).Port
        Stop-ProcessState -State $tunnelProcess -Name "tunnel-client" -ForceExternal -Trigger "explicit-restart" -RecoveryAction "restart-tunnel" -RecoveryId $restartRecoveryId
        Stop-PortOwner -Port $tunnelPort -Name "tunnel-client" -ExpectedCommandPattern $tunnelCommandPattern -Trigger "explicit-restart" -RecoveryAction "restart-tunnel" -RecoveryId $restartRecoveryId
        Start-Sleep -Seconds $RestartDelaySeconds
        $tunnelProcess = Start-TunnelClient -Trigger "explicit-restart" -RecoveryAction "restart-tunnel" -RecoveryId $restartRecoveryId
      }

      $bridgeReadinessFailures = 0
      $bridgeReadinessFailureStartedAt = $null
      $tunnelReadinessFailures = 0
      $tunnelReadinessFailureStartedAt = $null
      Write-RestartAck -Request $request -Action "restart-$mode"
    }
    elseif (-not $bridgeReady) {
      $bridgeReadinessFailureAgeSeconds = if ($bridgeReadinessFailureStartedAt) {
        [int][math]::Floor(((Get-Date) - $bridgeReadinessFailureStartedAt).TotalSeconds)
      } else { 0 }
      $bridgeReadinessGraceSeconds = Get-BridgeReadinessGraceSeconds -HasBeenReady $bridgeHasBeenReady -AliveGraceSeconds $AliveReadinessGraceSeconds -StartupGraceSeconds $StartupReadinessGraceSeconds
      if (Test-BridgeReadinessRecoveryDue -ProcessAlive $bridgeProcessAlive -Failures $bridgeReadinessFailures -FailureAgeSeconds $bridgeReadinessFailureAgeSeconds -FailureThreshold $ConsecutiveFailureThreshold -GraceSeconds $bridgeReadinessGraceSeconds) {
        $bridgeRecoveryReason = if (-not $bridgeProcessAlive) { "process-exited" } else { "readiness-sustained" }
        $bridgeRecoveryId = [guid]::NewGuid().ToString("N")
        $bridgePreviousProcessState = $bridgeProcess
        $bridgeProcessId = if ($bridgeProcess -and $bridgeProcess.Process) { [int]$bridgeProcess.Process.Id } else { 0 }
        $bridgeProcessExitCode = $null
        if (-not $bridgeProcessAlive -and $bridgeProcess -and $bridgeProcess.Process) {
          try {
            $bridgeProcess.Process.Refresh()
            if ($bridgeProcess.Process.HasExited) { $bridgeProcessExitCode = [int]$bridgeProcess.Process.ExitCode }
          }
          catch {}
        }
        $bridgeRecoveryFailureCount = $bridgeReadinessFailures
        $bridgePreviousProcess = if ($bridgePreviousProcessState -and $bridgePreviousProcessState.Process) { $bridgePreviousProcessState.Process } else { $null }
        Write-BridgeWatchdogLifecycleEvent -Component "bridge-http" -EventType "process-exit-observed" -Process $bridgePreviousProcess -Port $BridgePort -Trigger $bridgeRecoveryReason -RecoveryAction "restart-http" -RecoveryId $bridgeRecoveryId -ReadinessFailures $bridgeRecoveryFailureCount
        $bridgeRecoveryEvidence = Get-BridgeRecoveryEvidence -ReadinessFailures $bridgeRecoveryFailureCount -ProcessAlive $bridgeProcessAlive -ProcessId $bridgeProcessId -ProcessExitCode $bridgeProcessExitCode -ProcessState $bridgePreviousProcessState -RecoveryReason $bridgeRecoveryReason -ReadinessFailureAgeSeconds $bridgeReadinessFailureAgeSeconds -AliveGraceSeconds $bridgeReadinessGraceSeconds -StartupPhase (-not $bridgeHasBeenReady) -FirstFailureCheckpoint $bridgeFirstFailureCheckpoint
        Save-BridgeStallRecoveryEvidence -RecoveryId $bridgeRecoveryId -Evidence $bridgeRecoveryEvidence
        Write-BridgeLog "Bridge HTTP recovery triggered reason=$bridgeRecoveryReason readinessFailures=$bridgeReadinessFailures threshold=$ConsecutiveFailureThreshold ageSeconds=$bridgeReadinessFailureAgeSeconds graceSeconds=$bridgeReadinessGraceSeconds" "warn"
        Stop-ProcessState -State $bridgePreviousProcessState -Name "bridge HTTP" -ForceExternal -Trigger $bridgeRecoveryReason -RecoveryAction "restart-http" -RecoveryId $bridgeRecoveryId
        Stop-PortOwner -Port $BridgePort -Name "bridge HTTP" -ExpectedCommandPattern $bridgeCommandPattern -Trigger $bridgeRecoveryReason -RecoveryAction "restart-http" -RecoveryId $bridgeRecoveryId
        Start-Sleep -Seconds $RestartDelaySeconds
        $bridgeReplacementState = Start-BridgeHttp -Trigger $bridgeRecoveryReason -RecoveryAction "restart-http" -RecoveryId $bridgeRecoveryId
        Write-BridgeWatchdogLifecycleEvent -Component "bridge-http" -EventType "process-recovery" -Process $bridgePreviousProcess -ReplacementProcess $(if ($bridgeReplacementState) { $bridgeReplacementState.Process } else { $null }) -Port $BridgePort -Trigger $bridgeRecoveryReason -RecoveryAction "restart-http" -RecoveryId $bridgeRecoveryId -ReadinessFailures $bridgeRecoveryFailureCount
        $bridgeProcess = $bridgeReplacementState
        $bridgeHasBeenReady = $false
        $bridgeReadinessFailures = 0
        $bridgeReadinessFailureStartedAt = $null
        Write-RestartAck -Request $null -Action "auto-restart-http-$bridgeRecoveryReason" -Evidence $bridgeRecoveryEvidence
      }
      else {
        Write-BridgeLog "Bridge HTTP readiness probe failed ($bridgeReadinessFailures/$ConsecutiveFailureThreshold) while process is alive; ageSeconds=$bridgeReadinessFailureAgeSeconds graceSeconds=$bridgeReadinessGraceSeconds; deferring restart" "warn"
      }
    }
    elseif (-not $tunnelReady) {
      $tunnelReadinessFailureAgeSeconds = if ($tunnelReadinessFailureStartedAt) {
        [int][math]::Floor(((Get-Date) - $tunnelReadinessFailureStartedAt).TotalSeconds)
      } else { 0 }
      if (Test-BridgeReadinessRecoveryDue -ProcessAlive $tunnelProcessAlive -Failures $tunnelReadinessFailures -FailureAgeSeconds $tunnelReadinessFailureAgeSeconds -FailureThreshold $ConsecutiveFailureThreshold -GraceSeconds $TunnelAliveReadinessGraceSeconds) {
        $tunnelRecoveryReason = if (-not $tunnelProcessAlive) { "process-exited" } else { "readiness-threshold" }
        $tunnelRecoveryId = [guid]::NewGuid().ToString("N")
        $tunnelRecoveryFailureCount = $tunnelReadinessFailures
        $tunnelPreviousProcessState = $tunnelProcess
        $tunnelPreviousProcess = if ($tunnelPreviousProcessState -and $tunnelPreviousProcessState.Process) { $tunnelPreviousProcessState.Process } else { $null }
        $tunnelProcessEvidenceBeforeRecovery = Get-BridgeWatchdogProcessSnapshot -Process $tunnelPreviousProcess -Trigger $tunnelRecoveryReason -ReadinessFailures $tunnelRecoveryFailureCount
        Write-BridgeWatchdogLifecycleEvent -Component "tunnel-client" -EventType "process-exit-observed" -Process $tunnelPreviousProcess -Port ([Uri]$TunnelBaseUrl).Port -Trigger $tunnelRecoveryReason -RecoveryAction "restart-tunnel" -RecoveryId $tunnelRecoveryId -ReadinessFailures $tunnelRecoveryFailureCount
        Write-BridgeLog "Tunnel recovery triggered reason=$tunnelRecoveryReason readinessFailures=$tunnelReadinessFailures threshold=$ConsecutiveFailureThreshold" "warn"
        $tunnelPort = ([Uri]$TunnelBaseUrl).Port
        Stop-ProcessState -State $tunnelPreviousProcessState -Name "tunnel-client" -ForceExternal -Trigger $tunnelRecoveryReason -RecoveryAction "restart-tunnel" -RecoveryId $tunnelRecoveryId
        Stop-PortOwner -Port $tunnelPort -Name "tunnel-client" -ExpectedCommandPattern $tunnelCommandPattern -Trigger $tunnelRecoveryReason -RecoveryAction "restart-tunnel" -RecoveryId $tunnelRecoveryId
        Start-Sleep -Seconds $RestartDelaySeconds
        $tunnelReplacementState = Start-TunnelClient -Trigger $tunnelRecoveryReason -RecoveryAction "restart-tunnel" -RecoveryId $tunnelRecoveryId
        $tunnelReplacementProcess = if ($tunnelReplacementState) { $tunnelReplacementState.Process } else { $null }
        Write-BridgeWatchdogLifecycleEvent -Component "tunnel-client" -EventType "process-recovery" -Process $tunnelPreviousProcess -ReplacementProcess $tunnelReplacementProcess -Port $tunnelPort -Trigger $tunnelRecoveryReason -RecoveryAction "restart-tunnel" -RecoveryId $tunnelRecoveryId -ReadinessFailures $tunnelRecoveryFailureCount
        $tunnelRecoveryEvidence = [ordered]@{
          recoveryReason = $tunnelRecoveryReason
          recoveryAction = "restart-tunnel"
          readinessFailures = $tunnelRecoveryFailureCount
          readinessFailureAgeSeconds = $tunnelReadinessFailureAgeSeconds
          aliveReadinessGraceSeconds = $TunnelAliveReadinessGraceSeconds
          processBeforeRecovery = $tunnelProcessEvidenceBeforeRecovery
          processAfterRecovery = Get-BridgeWatchdogProcessSnapshot -Process $tunnelPreviousProcess -Trigger $tunnelRecoveryReason -ReadinessFailures $tunnelRecoveryFailureCount
          replacementProcess = Get-BridgeWatchdogProcessSnapshot -Process $tunnelReplacementProcess -Trigger "replacement"
        }
        $tunnelProcess = $tunnelReplacementState
        $tunnelReadinessFailures = 0
        $tunnelReadinessFailureStartedAt = $null
        Write-RestartAck -Request $null -Action "auto-restart-tunnel-$tunnelRecoveryReason" -Evidence $tunnelRecoveryEvidence
      }
      else {
        Write-BridgeLog "Tunnel readiness probe failed ($tunnelReadinessFailures/$ConsecutiveFailureThreshold) while process is alive; ageSeconds=$tunnelReadinessFailureAgeSeconds graceSeconds=$TunnelAliveReadinessGraceSeconds; deferring restart" "warn"
      }
    }

    if ($Once) { break }
    Start-Sleep -Seconds $CheckIntervalSeconds
  } while ($true)
}
finally {
  if ($Once -or $DryRun) {
    $cleanupTrigger = if ($DryRun) { "dry-run-cleanup" } else { "one-shot-cleanup" }
    Stop-ProcessState -State $tunnelProcess -Name "tunnel-client" -Trigger $cleanupTrigger -RecoveryAction "stop"
    Stop-ProcessState -State $bridgeProcess -Name "bridge HTTP" -Trigger $cleanupTrigger -RecoveryAction "stop"
  }

  if ($watchdogMutex) {
    try {
      $watchdogMutex.ReleaseMutex() | Out-Null
      Write-BridgeLog "Released watchdog singleton lock"
    }
    catch {
      Write-BridgeLog "Failed to release watchdog singleton lock: $($_.Exception.Message)" "warn"
    }
    finally {
      $watchdogMutex.Dispose()
    }
  }
}
