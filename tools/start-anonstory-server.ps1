param(
    [string]$Root = "examples\h5mota\AnonStory\runtime",
    [int]$Port = 1055
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$RuntimeRoot = Resolve-Path (Join-Path $RepoRoot $Root)
$Server = Join-Path $RepoRoot "tools\local-h5mota-server.mjs"

Push-Location $RepoRoot
try {
    node $Server --root $RuntimeRoot --port $Port
}
finally {
    Pop-Location
}
