$ErrorActionPreference = "Stop"
$secure = Read-Host "Choose your owner password (minimum 12 characters)" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:CANELA_BOOTSTRAP_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  $hash = & node (Join-Path $PSScriptRoot "..\functions\owner-hash.js")
  if ($LASTEXITCODE -ne 0 -or $hash -notmatch '^[a-f0-9]{48}:[a-f0-9]{128}$') { throw "Password hashing failed." }
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  Remove-Item Env:CANELA_BOOTSTRAP_PASSWORD -ErrorAction SilentlyContinue
  $secure.Dispose()
}
try {
  # Send only the salted hash; do not store passwords or credentials in a file.
  $hash | & firebase.cmd functions:secrets:set CANELA_OWNER_BOOTSTRAP_HASH --data-file=- --project canela-recognition
  if ($LASTEXITCODE -ne 0) { throw "Firebase secret setup failed." }
  Write-Host "Owner bootstrap configured. Deploy Firebase Functions, then sign in as Executive_Eagle."
} finally { Remove-Variable hash -ErrorAction SilentlyContinue }
