# Toglie il Lettore prezzi ESP da questo PC.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
foreach ($nome in 'wscript.exe', 'node.exe') {
  Get-CimInstance Win32_Process -Filter "Name='$nome'" |
    Where-Object { $_.CommandLine -like '*LettoreESP*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
}
Start-Sleep -Seconds 1
Remove-Item (Join-Path ([Environment]::GetFolderPath('Startup')) 'LettoreESP.vbs') -Force -ErrorAction SilentlyContinue
if (Test-Path 'C:\LettoreESP') { Remove-Item 'C:\LettoreESP' -Recurse -Force }
[System.Windows.Forms.MessageBox]::Show("Lettore prezzi ESP tolto da questo PC.", 'Lettore prezzi ESP') | Out-Null
