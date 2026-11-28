# Dot-source from any directory. Environment changes last only in this PowerShell.
param([string]$WorkDir)
$motaRoot = (Get-Item -LiteralPath $PSScriptRoot).Parent.Parent.FullName
if (-not $WorkDir) { $WorkDir = Join-Path $motaRoot 'target/ds-work' }
if (-not (Test-Path -LiteralPath (Join-Path $WorkDir 'records.json') -PathType Leaf)) {
    throw "H5Mota work cache not found at $WorkDir (missing records.json)"
}
$env:H5MOTA_WORK = (Resolve-Path -LiteralPath $WorkDir).Path
if (-not $env:H5MOTA_BROWSER_PATH) {
    $motaBrowser = @(
        (Join-Path $env:ProgramFiles 'Google/Chrome/Application/chrome.exe')
        (Join-Path ${env:ProgramFiles(x86)} 'Microsoft/Edge/Application/msedge.exe')
    ) | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
    if ($motaBrowser) { $env:H5MOTA_BROWSER_PATH = $motaBrowser }
}
if ($env:H5MOTA_BROWSER_PATH) { $env:CHROME_PATH = $env:H5MOTA_BROWSER_PATH }
