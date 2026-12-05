param(
    [Parameter(Mandatory)][string]$Base,
    [Parameter(Mandatory)][string]$Job,
    [Parameter(Mandatory)][ValidateSet('north', 'coin')][string]$Mode,
    [Parameter(Mandatory)][int]$Seed,
    [Parameter(Mandatory)][string]$Lane,
    [Parameter(Mandatory)][ValidateRange(5,36000)][int]$Seconds
)
$ErrorActionPreference = 'Stop'
$program = Join-Path $Job 'focus-b.exe'
$ledger = Join-Path $Job 'seed134.txt'
$dest = Join-Path $Job $Lane
$taskName = "Codex-Qiyue-$Mode-$Lane"
if ((Test-Path -LiteralPath $dest) -or (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue)) {
    throw "Lane already exists: $Lane"
}
if (!(Test-Path -LiteralPath $program -PathType Leaf) -or !(Test-Path -LiteralPath $ledger -PathType Leaf)) {
    throw 'Missing solver or seed'
}
$arguments = '"{0}" {1} {2} {3} "{4}"' -f $ledger, $Mode, $Seed, $Seconds, $dest
$action = New-ScheduledTaskAction -Execute $program -Argument $arguments -WorkingDirectory $Base
$principal = New-ScheduledTaskPrincipal -UserId (& whoami) -LogonType S4U -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Seconds ($Seconds + 180)) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $taskName -Action $action -Principal $principal -Settings $settings | Out-Null
Start-ScheduledTask -TaskName $taskName
Get-ScheduledTask -TaskName $taskName | Select-Object TaskName, State
