$ErrorActionPreference = 'Stop'
$envFile = Join-Path (Split-Path -Parent $PSScriptRoot) '.env'

if (-not (Test-Path -LiteralPath $envFile)) {
  throw "Fichier introuvable : $envFile"
}

$gmail = (Read-Host 'Adresse Gmail qui enverra les codes').Trim().ToLowerInvariant()
if ($gmail -notmatch '^[^\s@]+@gmail\.com$') {
  throw 'Saisis une adresse @gmail.com valide.'
}

$securePassword = Read-Host 'Mot de passe application Google (saisie masquee)' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
  $appPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) -replace '\s', ''
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}
if ($appPassword.Length -ne 16) {
  throw "Le mot de passe application Google doit contenir les 16 caracteres fournis par Google. Les espaces de presentation sont retires automatiquement."
}

$smtpPort = (Read-Host 'Port Gmail : 465 pour SSL ou 587 pour STARTTLS [465]').Trim()
if ([string]::IsNullOrWhiteSpace($smtpPort)) { $smtpPort = '465' }
if ($smtpPort -notin @('465', '587')) {
  $appPassword = $null
  $securePassword.Dispose()
  throw 'Choisis le port 465 (SSL) ou 587 (STARTTLS).'
}
$smtpSecure = if ($smtpPort -eq '465') { 'true' } else { 'false' }

$lines = [System.Collections.Generic.List[string]]::new()
$lines.AddRange([IO.File]::ReadAllLines($envFile))
$smtpValues = @{
  SMTP_HOST = 'smtp.gmail.com'
  SMTP_PORT = $smtpPort
  SMTP_SECURE = $smtpSecure
  SMTP_USER = $gmail
  SMTP_APP_PASSWORD = $appPassword
  SMTP_FROM = $gmail
}
foreach ($entry in $smtpValues.GetEnumerator()) {
  for ($i = $lines.Count - 1; $i -ge 0; $i--) {
    if ($lines[$i] -match "^$($entry.Key)=") { $lines.RemoveAt($i) }
  }
  $line = "$($entry.Key)=$($entry.Value)"
  $lines.Add($line)
}

[IO.File]::WriteAllLines($envFile, $lines, [Text.UTF8Encoding]::new($false))
$appPassword = $null
$securePassword.Dispose()
Write-Host 'Configuration Gmail enregistrée dans backend/.env (fichier local ignoré par Git).'
Write-Host 'Vérification de la connexion SMTP Gmail...'
& node (Join-Path $PSScriptRoot 'verify-email.js')
if ($LASTEXITCODE -ne 0) {
  throw "La vérification Gmail SMTP a échoué (code $LASTEXITCODE). Lis le diagnostic ci-dessus : identifiants, connexion DNS/réseau ou TLS. Aucun mot de passe n'est affiché."
}
Write-Host 'Redémarre maintenant le serveur API pour appliquer la configuration.'
