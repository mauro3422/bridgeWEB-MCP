$ErrorActionPreference = "Stop"
$watchdog = Join-Path $PSScriptRoot "start-bridge-http-watchdog.ps1"
$tokens = $null
$errors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($watchdog,[ref]$tokens,[ref]$errors)
if ($errors.Count) { throw ($errors | Out-String) }
$function = $ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq "Test-BridgeReadinessRecoveryDue"},$true)
if (-not $function) {throw "Recovery policy missing"}
. ([scriptblock]::Create($function.Extent.Text))
$graceFunction = $ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq "Get-BridgeReadinessGraceSeconds"},$true)
if (-not $graceFunction) {throw "Bridge grace selection policy missing"}
. ([scriptblock]::Create($graceFunction.Extent.Text))
$cases = @(
  @{alive=$false;failures=0;age=0;expected=$true},
  @{alive=$true;failures=6;age=40;expected=$false},
  @{alive=$true;failures=3;age=89;expected=$false},
  @{alive=$true;failures=2;age=180;expected=$false},
  @{alive=$true;failures=3;age=90;expected=$true},
  @{alive=$true;failures=6;age=120;expected=$true},
  @{alive=$true;failures=0;age=0;expected=$false}
)
foreach($c in $cases){
  $actual = Test-BridgeReadinessRecoveryDue -ProcessAlive $c.alive -Failures $c.failures -FailureAgeSeconds $c.age -FailureThreshold 3 -GraceSeconds 90
  if($actual -ne $c.expected){throw ("Policy failed: "+($c | ConvertTo-Json -Compress))}
}
if ((Get-BridgeReadinessGraceSeconds -HasBeenReady $false -AliveGraceSeconds 90 -StartupGraceSeconds 180) -ne 180) { throw "Bridge startup grace was not selected before first readiness" }
if ((Get-BridgeReadinessGraceSeconds -HasBeenReady $true -AliveGraceSeconds 90 -StartupGraceSeconds 180) -ne 90) { throw "Bridge alive grace was not selected after first readiness" }
$commands=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.CommandAst] -and $n.GetCommandName() -eq "Test-BridgeReadinessRecoveryDue"},$true))
if($commands.Count -ne 2){throw "Both HTTP and tunnel must use recovery policy"}
$graceCommands=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.CommandAst] -and $n.GetCommandName() -eq "Get-BridgeReadinessGraceSeconds"},$true))
if($graceCommands.Count -ne 1 -or -not ($graceCommands.Extent.Text -match 'StartupReadinessGraceSeconds')){throw "Bridge startup grace not wired"}
if(-not ($commands.Extent.Text -match 'TunnelAliveReadinessGraceSeconds')){throw "Tunnel grace not wired"}
Write-Output "PASS: $($cases.Count) recovery decisions; startup grace selection; both processes wired; no production process touched."
