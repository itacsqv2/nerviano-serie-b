<#
.SYNOPSIS
  Crea (o rimuove) l'attività pianificata di Windows che aggiorna i dati ogni martedì.

.DESCRIPTION
  Registra «NervianoBasket-AggiornaDati» nel Task Scheduler, per l'utente corrente:
    - ogni martedì alle 11:30 (ora del PC);
    - se il PC era spento o in stop a quell'ora, parte appena possibile (StartWhenAvailable);
    - solo con la rete disponibile; si ferma dopo 1 ora;
    - gira solo con l'utente collegato (servono le credenziali di Git e di GitHub CLI).
  Non servono diritti di amministratore.

.PARAMETER Ora
  Orario di avvio, formato HH:mm. Default 11:30.

.PARAMETER Unisci
  Passa -Unisci allo script: la PR viene unita da sola se i controlli sono verdi (pubblica il sito).
  Di default è spento.

.PARAMETER UnisciConSchede
  Con -Unisci: unisce da sola la PR anche se contiene schede di scouting riscritte da Claude.
  Senza questo parametro, se le schede cambiano la PR resta aperta da rivedere.

.PARAMETER Rimuovi
  Toglie l'attività pianificata.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\windows\installa-attivita-martedi.ps1
  powershell -ExecutionPolicy Bypass -File scripts\windows\installa-attivita-martedi.ps1 -Ora 08:00 -Unisci -UnisciConSchede
  powershell -ExecutionPolicy Bypass -File scripts\windows\installa-attivita-martedi.ps1 -Rimuovi
#>
[CmdletBinding()]
param(
  [string]$Ora = '11:30',
  [switch]$Unisci,
  [switch]$UnisciConSchede,
  [switch]$Rimuovi
)

$ErrorActionPreference = 'Stop'
$nome = 'NervianoBasket-AggiornaDati'

if ($Rimuovi) {
  if (Get-ScheduledTask -TaskName $nome -ErrorAction SilentlyContinue) {
    Unregister-ScheduledTask -TaskName $nome -Confirm:$false
    Write-Host "Attività «$nome» rimossa."
  } else {
    Write-Host "L'attività «$nome» non esiste."
  }
  return
}

if ($Ora -notmatch '^\d{2}:\d{2}$') { throw 'Formato ora non valido: usa HH:mm, per esempio 11:30.' }
$script = (Resolve-Path (Join-Path $PSScriptRoot 'aggiorna-settimanale.ps1')).Path
$argomenti = "-NoProfile -ExecutionPolicy Bypass -File `"$script`""
if ($Unisci) { $argomenti += ' -Unisci' }
if ($UnisciConSchede) {
  if (-not $Unisci) { throw '-UnisciConSchede richiede -Unisci.' }
  $argomenti += ' -UnisciConSchede'
}

$azione = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $argomenti
$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Tuesday -At $Ora
$impostazioni = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 1) -MultipleInstances IgnoreNew
$utente = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $utente -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $nome -Action $azione -Trigger $trigger -Settings $impostazioni -Principal $principal `
  -Description 'Aggiorna i dati di Nerviano Basket da FIP e PlayBasket e apre la pull request.' -Force | Out-Null

Write-Host "Attività «$nome» creata: ogni martedì alle $Ora$(if ($UnisciConSchede) { ', con unione automatica anche delle schede' } elseif ($Unisci) { ', con unione automatica (non se ci sono schede riscritte)' } else { ', senza unione automatica' })."
Write-Host "Log in: $(Join-Path $env:LOCALAPPDATA 'nerviano-basket\log')  (ultimo-esito.txt dice com'è andata l'ultima volta)"
Write-Host "Prova subito:   Start-ScheduledTask -TaskName $nome"
Write-Host "Prova a secco:  powershell -ExecutionPolicy Bypass -File `"$script`" -Prova"
