$ErrorActionPreference = "Stop"

$RepoUrl = "https://github.com/myvlink/lot-map-antigravity.git"
$PluginDir = Join-Path $env:USERPROFILE ".gemini\config\plugins\lot-map"

foreach ($cmd in @("git", "node", "npm")) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
    throw "'$cmd' is required but not installed."
  }
}

$ParentDir = Split-Path -Parent $PluginDir
if (-not (Test-Path $ParentDir)) {
  New-Item -ItemType Directory -Path $ParentDir -Force | Out-Null
}

if (Test-Path (Join-Path $PluginDir ".git")) {
  Write-Host "Updating Lot Map in $PluginDir..."
  git -C $PluginDir pull --ff-only
} elseif (Test-Path $PluginDir) {
  throw "$PluginDir already exists and is not a git repository. Move or remove it first, then re-run this installer."
} else {
  Write-Host "Cloning Lot Map into $PluginDir..."
  git clone --depth 1 $RepoUrl $PluginDir
}

Write-Host "Installing runtime dependencies..."
Push-Location $PluginDir
try {
  npm ci --omit=dev
} finally {
  Pop-Location
}

Write-Host ""
Write-Host "Done! Lot Map is installed at $PluginDir."
Write-Host "Open Antigravity -> Side pane '+' -> Lot Map (or restart Antigravity if it does not appear immediately)."
