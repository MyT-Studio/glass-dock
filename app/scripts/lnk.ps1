param([Parameter(Mandatory=$true)][string]$Path)

$ErrorActionPreference = 'Stop'
try {
  $sh = New-Object -ComObject WScript.Shell
  $s = $sh.CreateShortcut($Path)
  $o = [pscustomobject]@{
    target = [string]$s.TargetPath
    args   = [string]$s.Arguments
    cwd    = [string]$s.WorkingDirectory
    icon   = [string]$s.IconLocation
  }
  $o | ConvertTo-Json -Compress
} catch {
  Write-Output 'FAIL'
  exit 1
}
