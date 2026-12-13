# Installa (o aggiorna) il Lettore prezzi ESP di WinStudio su questo PC.
# Si lancia con Installa.cmd dalla cartella preparata (contiene gia' node.exe e tutto il resto).
$ErrorActionPreference = 'Stop'
$sorgente = $PSScriptRoot
$dest = 'C:\LettoreESP'
$avvioAutomatico = Join-Path ([Environment]::GetFolderPath('Startup')) 'LettoreESP.vbs'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
function Passo($testo) { Write-Host "  $testo" -ForegroundColor Cyan }

# Finestra per utente e password, sempre in primo piano (Get-Credential si apriva dietro la finestra nera)
function ChiediCredenziali {
  $f = New-Object System.Windows.Forms.Form
  $f.Text = 'Lettore prezzi ESP - accesso Edilsider'
  $f.Size = New-Object System.Drawing.Size(420, 285)
  $f.StartPosition = 'CenterScreen'
  $f.TopMost = $true
  $f.FormBorderStyle = 'FixedDialog'
  $f.MaximizeBox = $false
  $f.MinimizeBox = $false
  $l = New-Object System.Windows.Forms.Label
  $l.Text = 'Utente, password e PIN del sito Edilsider (crm.edilsiderspa.it).' + [Environment]::NewLine + 'Restano solo su questo PC.'
  $l.Location = New-Object System.Drawing.Point(15, 12); $l.Size = New-Object System.Drawing.Size(380, 36)
  $lu = New-Object System.Windows.Forms.Label; $lu.Text = 'Utente'; $lu.Location = New-Object System.Drawing.Point(15, 60); $lu.Size = New-Object System.Drawing.Size(80, 20)
  $tu = New-Object System.Windows.Forms.TextBox; $tu.Location = New-Object System.Drawing.Point(100, 58); $tu.Size = New-Object System.Drawing.Size(280, 22)
  $lp = New-Object System.Windows.Forms.Label; $lp.Text = 'Password'; $lp.Location = New-Object System.Drawing.Point(15, 95); $lp.Size = New-Object System.Drawing.Size(80, 20)
  $tp = New-Object System.Windows.Forms.TextBox; $tp.Location = New-Object System.Drawing.Point(100, 93); $tp.Size = New-Object System.Drawing.Size(280, 22); $tp.UseSystemPasswordChar = $true
  $lpin = New-Object System.Windows.Forms.Label; $lpin.Text = 'PIN'; $lpin.Location = New-Object System.Drawing.Point(15, 130); $lpin.Size = New-Object System.Drawing.Size(80, 20)
  $tpin = New-Object System.Windows.Forms.TextBox; $tpin.Location = New-Object System.Drawing.Point(100, 128); $tpin.Size = New-Object System.Drawing.Size(280, 22); $tpin.Text = 'CLIENTE'
  $ok = New-Object System.Windows.Forms.Button; $ok.Text = 'Installa'; $ok.Location = New-Object System.Drawing.Point(200, 175); $ok.Size = New-Object System.Drawing.Size(85, 30); $ok.DialogResult = 'OK'
  $no = New-Object System.Windows.Forms.Button; $no.Text = 'Annulla'; $no.Location = New-Object System.Drawing.Point(295, 175); $no.Size = New-Object System.Drawing.Size(85, 30); $no.DialogResult = 'Cancel'
  $f.Controls.AddRange(@($l, $lu, $tu, $lp, $tp, $lpin, $tpin, $ok, $no))
  $f.AcceptButton = $ok; $f.CancelButton = $no
  $f.Add_Shown({ $f.Activate(); $tu.Focus() })
  $esito = $f.ShowDialog()
  $r = if ($esito -eq 'OK' -and $tu.Text.Trim() -and $tp.Text) { @{ utente = $tu.Text.Trim(); password = $tp.Text; pin = $tpin.Text.Trim() } } else { $null }
  $f.Dispose()
  return $r
}

function Avviso($testo, $icona = 'Information') {
  $sopra = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true }
  [System.Windows.Forms.MessageBox]::Show($sopra, $testo, 'Lettore prezzi ESP', 'OK', $icona) | Out-Null
  $sopra.Dispose()
}

Write-Host ''
Write-Host '  Lettore prezzi ESP - installazione' -ForegroundColor White
Write-Host ''
try {
  Passo 'Preparo i file...'
  Get-ChildItem $sorgente -Recurse -File | Unblock-File

  # 1. Ferma il lettore se sta girando (prima il ciclo di riavvio, poi node)
  foreach ($nome in 'wscript.exe', 'node.exe') {
    Get-CimInstance Win32_Process -Filter "Name='$nome'" |
      Where-Object { $_.CommandLine -like '*LettoreESP*' } |
      ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  }
  Start-Sleep -Seconds 1

  Passo 'Copio il programma in C:\LettoreESP...'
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
  Passo 'Scrivi utente, password e PIN di Edilsider nella finestra che si e'' aperta...'
  $cred = ChiediCredenziali
  if (-not $cred) { throw 'Installazione annullata: servono utente e password di Edilsider.' }
  # Virgolette per il file .env di Node: tra doppie virgolette \n diventerebbe un a capo, quindi per ultime
  function Valore($v) {
    if ($v -notmatch "'") { return "'$v'" }
    if ($v -notmatch '`') { return '`' + $v + '`' }
    if ($v -notmatch '"' -and $v -notmatch '\n') { return '"' + $v + '"' }
    throw "La password contiene insieme apice, accento grave e virgolette: non si puo' scrivere nel file. Cambiala su Edilsider."
  }
  $utente = $cred.utente
  $password = $cred.password
  $pin = $cred.pin
  # UTF-8 senza BOM: con ascii le lettere accentate diventano "?", con il BOM Node legge male la prima riga
  $righe = [string[]]@("CRM_USER=$(Valore $utente)", "CRM_PASSWORD=$(Valore $password)", "CRM_PIN=$(Valore $pin)")
  [System.IO.File]::WriteAllLines("$dest\.env", $righe, (New-Object System.Text.UTF8Encoding $false))

  Passo 'Provo il login a Edilsider (qualche secondo)...'
  # 5. Prova del login prima di avviare (via cmd: in PowerShell 5.1 una riga su stderr fermerebbe lo script)
  $prova = cmd /c "`"$dest\node.exe`" --env-file=`"$dest\.env`" `"$dest\lettore-esp\src\prova-login.ts`" 2>&1" | Out-String
  if ($prova -notmatch 'LOGIN_OK') {
    throw "Login a Edilsider non riuscito: controlla utente e password e rilancia Installa.`n`n$($prova.Trim())"
  }

  Passo 'Avvio il lettore...'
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
