# Prepara la cartella da copiare su un PC per installare il Lettore prezzi ESP.
# Registra il PC in WinStudio (esp_lettori) con un token nuovo: una cartella vecchia con lo stesso nome smette di funzionare.
# La cartella contiene solo la chiave pubblica di Supabase e il token di quel PC, mai la chiave di servizio.
param(
  [Parameter(Mandatory = $true)][string]$Nome,
  [Parameter(Mandatory = $true)][ValidateRange(1, 9)][int]$Priorita,
  [string]$Uscita = (Join-Path ([Environment]::GetFolderPath('Desktop')) "LettoreESP-$Nome")
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$org = '00000000-0000-0000-0000-000000000001'

function Valore($righe, $chiave) {
  $r = $righe | Where-Object { $_ -match "^\s*$chiave\s*=" } | Select-Object -First 1
  if (-not $r) { throw "Chiave $chiave non trovata in .env.local" }
  return ($r -replace "^\s*$chiave\s*=\s*", '').Trim().Trim('"')
}
$envLocal = Get-Content (Join-Path $repo '.env.local')
$url = Valore $envLocal 'NEXT_PUBLIC_SUPABASE_URL'
$anon = Valore $envLocal 'NEXT_PUBLIC_SUPABASE_ANON_KEY'
$servizio = Valore $envLocal 'SUPABASE_SERVICE_ROLE_KEY'

# 1. Token nuovo; nel DB solo la sua impronta sha256
$byte = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($byte)
$token = -join ($byte | ForEach-Object { $_.ToString('x2') })
$sha = [System.Security.Cryptography.SHA256]::Create().ComputeHash([System.Text.Encoding]::UTF8.GetBytes($token))
$hash = -join ($sha | ForEach-Object { $_.ToString('x2') })

# Con l'identita' predefinita di PowerShell (simile a un browser) Supabase rifiuta la chiave segreta
$h = @{ apikey = $servizio; Authorization = "Bearer $servizio"; 'Content-Type' = 'application/json'; Prefer = 'return=representation' }
$nomeUrl = [uri]::EscapeDataString($Nome)
$esistente = Invoke-RestMethod "$url/rest/v1/esp_lettori?organization_id=eq.$org&nome=eq.$nomeUrl&select=id" -Headers $h -UserAgent 'winstudio-prepara-cartella'
$corpo = @{ organization_id = $org; nome = $Nome; priorita = $Priorita; token_hash = $hash } | ConvertTo-Json
if ($esistente.Count -gt 0) {
  Invoke-RestMethod "$url/rest/v1/esp_lettori?id=eq.$($esistente[0].id)" -Method Patch -Headers $h -UserAgent 'winstudio-prepara-cartella' -Body ([System.Text.Encoding]::UTF8.GetBytes($corpo)) | Out-Null
  Write-Output "PC '$Nome' gia' registrato: token sostituito"
} else {
  Invoke-RestMethod "$url/rest/v1/esp_lettori" -Method Post -Headers $h -UserAgent 'winstudio-prepara-cartella' -Body ([System.Text.Encoding]::UTF8.GetBytes($corpo)) | Out-Null
  Write-Output "PC '$Nome' registrato"
}

# 2. Cartella
if (Test-Path $Uscita) { Remove-Item $Uscita -Recurse -Force }
New-Item -ItemType Directory -Force "$Uscita\lettore-esp", "$Uscita\lib\esp" | Out-Null
Copy-Item (Get-Command node).Source "$Uscita\node.exe"
Copy-Item "$PSScriptRoot\src" "$Uscita\lettore-esp\src" -Recurse
Copy-Item "$PSScriptRoot\package.json", "$PSScriptRoot\package-lock.json" "$Uscita\lettore-esp\"
Copy-Item "$repo\lib\esp\lettore-regole.ts" "$Uscita\lib\esp\"
# Fuori dal repository non c'e' un package.json sopra lib/: lo dichiariamo ESM
Set-Content "$Uscita\lib\package.json" '{ "type": "module" }' -Encoding ascii
Push-Location "$Uscita\lettore-esp"
try { npm ci --omit=dev --no-audit --no-fund | Out-Null; if ($LASTEXITCODE -ne 0) { throw 'npm ci non riuscito' } } finally { Pop-Location }
Copy-Item "$PSScriptRoot\installa\*" $Uscita
$config = [ordered]@{ supabaseUrl = $url; anonKey = $anon; token = $token; nome = $Nome; priorita = $Priorita } | ConvertTo-Json
[System.IO.File]::WriteAllText("$Uscita\config.json", $config, (New-Object System.Text.UTF8Encoding $false))

# 3. Controllo: la chiave di servizio non deve esserci
if (Get-ChildItem $Uscita -Recurse -File -Include *.json, *.ts, *.ps1, *.cmd, *.txt | Select-String -SimpleMatch $servizio -List) {
  Remove-Item $Uscita -Recurse -Force
  throw 'La chiave di servizio e'' finita nella cartella: cartella cancellata'
}
Write-Output "Cartella pronta: $Uscita"
