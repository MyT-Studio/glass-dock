param(
  [Parameter(Mandatory = $true)][string]$Aumid,
  [Parameter(Mandatory = $true)][string]$OutPng
)
$ErrorActionPreference = 'Stop'
try {
  $parts = $Aumid.Split('!')
  $pkgName = $parts[0]
  $appId = if ($parts.Length -gt 1) { $parts[1] } else { 'App' }
  $pkg = Get-AppxPackage | Where-Object { $_.PackageFamilyName -eq $pkgName } | Select-Object -First 1
  if (-not $pkg) { Write-Output 'FAIL pkg'; exit 1 }
  $manifest = Get-AppxPackageManifest -Package $pkg.PackageFullName
  $apps = @($manifest.Package.Applications.Application)
  $app = $apps | Where-Object { $_.Id -eq $appId } | Select-Object -First 1
  if (-not $app) { $app = $apps | Select-Object -First 1 }
  if (-not $app) { Write-Output 'FAIL app'; exit 1 }
  $logos = @(
    $app.VisualElements.Square150x150Logo,
    $app.VisualElements.Square44x44Logo,
    $app.VisualElements.Logo
  ) | Where-Object { $_ }
  foreach ($rel in $logos) {
    $relWin = ([string]$rel) -replace '/', '\'
    $full = Join-Path $pkg.InstallLocation $relWin
    $dir = Split-Path $full
    $base = [IO.Path]::GetFileNameWithoutExtension($full)
    $ext = [IO.Path]::GetExtension($full)
    if (-not (Test-Path $dir)) { continue }
    $cands = @(Get-ChildItem -Path $dir -Filter ($base + '*') -File -ErrorAction SilentlyContinue |
      Where-Object { $_.Extension -eq $ext -and $_.Name -notmatch 'contrast' })
    $pick = $cands | Sort-Object Length -Descending | Select-Object -First 1
    if (-not $pick -and (Test-Path $full)) { $pick = Get-Item $full }
    if ($pick) {
      Copy-Item -LiteralPath $pick.FullName -Destination $OutPng -Force
      Write-Output ('OK ' + $pick.Name)
      exit 0
    }
  }
  Write-Output 'FAIL logo'
  exit 1
} catch {
  Write-Output ('FAIL ' + $_.Exception.Message)
  exit 1
}
