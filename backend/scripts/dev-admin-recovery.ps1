$ErrorActionPreference = 'Stop'
$envFile = Join-Path (Split-Path -Parent $PSScriptRoot) '.env'
if (-not (Test-Path -LiteralPath $envFile)) { throw 'backend/.env introuvable.' }

$nodeMode = $null
foreach ($line in [IO.File]::ReadAllLines($envFile)) {
  if ($line -match '^\s*NODE_ENV\s*=\s*(.*?)\s*$') { $nodeMode = $Matches[1].Trim('"', "'") }
}
if ($nodeMode -ne 'development') { throw 'Refusé : cette procédure locale fonctionne uniquement avec NODE_ENV=development dans backend/.env.' }

$email = (Read-Host 'Adresse e-mail du compte existant').Trim().ToLowerInvariant()
$securePassword = Read-Host 'Nouveau mot de passe (saisie masquée, 12 caractères minimum)' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try { $plainPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }

try {
  $env:BOA_DEV_RECOVERY_EMAIL = $email
  $env:BOA_DEV_RECOVERY_PASSWORD = $plainPassword
  & node (Join-Path $PSScriptRoot '..\src\scripts\dev-admin-reset.js')
  if ($LASTEXITCODE -ne 0) { throw 'La récupération locale a échoué.' }
} finally {
  Remove-Item Env:BOA_DEV_RECOVERY_EMAIL -ErrorAction SilentlyContinue
  Remove-Item Env:BOA_DEV_RECOVERY_PASSWORD -ErrorAction SilentlyContinue
  $plainPassword = $null
  $securePassword.Dispose()
}
