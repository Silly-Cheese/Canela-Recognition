param([switch]$Recover)
$ErrorActionPreference = "Stop"
$secure = Read-Host "Choose a unique owner password (minimum 12 characters)" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:CANELA_BOOTSTRAP_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  Push-Location (Join-Path $PSScriptRoot "..\functions")
  try {
    if ($Recover) { node bootstrap.js --recover } else { node bootstrap.js }
    if ($LASTEXITCODE -ne 0) { throw "Bootstrap failed." }
  } finally { Pop-Location }
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  Remove-Item Env:CANELA_BOOTSTRAP_PASSWORD -ErrorAction SilentlyContinue
}
