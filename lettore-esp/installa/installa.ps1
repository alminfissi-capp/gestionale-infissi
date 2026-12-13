# Installa (o aggiorna) il Lettore prezzi ESP di WinStudio su questo PC.
# Si lancia con Installa.cmd dalla cartella preparata (contiene gia' node.exe e tutto il resto).
$ErrorActionPreference = 'Stop'
$sorgente = $PSScriptRoot
$dest = 'C:\LettoreESP'
$avvioAutomatico = Join-Path ([Environment]::GetFolderPath('Startup')) 'LettoreESP.vbs'
Add-Type -AssemblyName System.Windows.Forms
function Avviso($testo, $icona = 'Information') {
  [System.Windows.Forms.MessageBox]::Show($testo, 'Lettore prezzi ESP', 'OK', $icona) | Out-Null
}

try {
  Get-ChildItem $sorgente -Recurse -File | Unblock-File

  # 1. Ferma il lettore se sta girando (prima il ciclo di riavvio, poi node)
  foreach ($nome in 'wscript.exe', 'node.exe') {
    Get-CimInstance Win32_Process -Filter "Name='$nome'" |
      Where-Object { $_.CommandLine -like '*LettoreESP*' } |
      ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  }
  Start-Sleep -Seconds 1

  # 2. Copia (log e stato.json di una installazione precedente restano)
  New-Item -ItemType Directory -Force $dest, "$dest\log" | Out-Null
  foreach ($voce in 'node.exe', 'config.json', 'lettore-esp', 'lib') {
    if (Test-Path "$dest\$voce") { Remove-Item "$dest\$voce" -Recurse -Force }
    Copy-Item "$sorgente\$voce" "$dest\$voce" -Recurse -Force
  }

  # 3. Solo questo utente (e SYSTEM/amministratori) legge la password e modifica il codice che parte all'avvio.
  #    Prima di scrivere la password; l'utente per SID (i nomi degli account Microsoft non sempre si risolvono).
  $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  icacls $dest /inheritance:r /grant:r "*$($sid):(OI)(CI)F" "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F" /Q | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Permessi della cartella $dest non impostati (icacls $LASTEXITCODE)" }
  icacls "$dest\*" /reset /T /Q | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Permessi dei file in $dest non impostati (icacls $LASTEXITCODE)" }

  # 4. Utente e password Edilsider: restano solo su questo PC
  $cred = Get-Credential -Message "Utente e password del sito Edilsider (crm.edilsiderspa.it)"
  if (-not $cred) { throw 'Installazione annullata: servono utente e password di Edilsider.' }
  # Virgolette per il file .env di Node: tra doppie virgolette \n diventerebbe un a capo, quindi per ultime
  function Valore($v) {
    if ($v -notmatch "'") { return "'$v'" }
    if ($v -notmatch '`') { return '`' + $v + '`' }
    if ($v -notmatch '"' -and $v -notmatch '\n') { return '"' + $v + '"' }
    throw "La password contiene insieme apice, accento grave e virgolette: non si puo' scrivere nel file. Cambiala su Edilsider."
  }
  $utente = $cred.UserName.TrimStart('\')
  $password = $cred.GetNetworkCredential().Password
  # UTF-8 senza BOM: con ascii le lettere accentate diventano "?", con il BOM Node legge male la prima riga
  $righe = [string[]]@("CRM_USER=$(Valore $utente)", "CRM_PASSWORD=$(Valore $password)")
  [System.IO.File]::WriteAllLines("$dest\.env", $righe, (New-Object System.Text.UTF8Encoding $false))

  # 5. Prova del login prima di avviare (via cmd: in PowerShell 5.1 una riga su stderr fermerebbe lo script)
  $prova = cmd /c "`"$dest\node.exe`" --env-file=`"$dest\.env`" `"$dest\lettore-esp\src\prova-login.ts`" 2>&1" | Out-String
  if ($prova -notmatch 'LOGIN_OK') {
    throw "Login a Edilsider non riuscito: controlla utente e password e rilancia Installa.`n`n$($prova.Trim())"
  }

  # 6. Avvio nascosto con riavvio automatico se si ferma; parte quando si entra in Windows con questo utente
  $vbs = @"
' Avvia il Lettore prezzi ESP nascosto e lo riavvia se si ferma.
Set sh = CreateObject("WScript.Shell")
Do
  sh.Run """$dest\node.exe"" --env-file=""$dest\.env"" ""$dest\lettore-esp\src\lettore.ts""", 0, True
  WScript.Sleep 30000
Loop
"@
  Set-Content "$dest\avvia.vbs" $vbs -Encoding ascii
  Set-Content $avvioAutomatico "CreateObject(""WScript.Shell"").Run ""wscript.exe """"$dest\avvia.vbs"""""", 0, False" -Encoding ascii
  Start-Process wscript.exe -ArgumentList "`"$dest\avvia.vbs`""

  Avviso "Lettore prezzi ESP installato e avviato.`n`nLogin a Edilsider riuscito. Parte da solo ogni volta che entri in Windows con questo utente (dopo un riavvio serve l'accesso a Windows).`nIn WinStudio: Impostazioni -> Collegamenti -> Lettore prezzi ESP deve dire 'attivo' entro un minuto.`n`nLog: $dest\log"
} catch {
  Avviso "Installazione non riuscita:`n`n$($_.Exception.Message)" 'Error'
  exit 1
}
