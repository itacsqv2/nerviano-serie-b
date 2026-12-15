<#
.SYNOPSIS
  Aggiornamento automatico dei dati dal PC: pipeline, validazione, build, commit di data/auto/ e pull request.

.DESCRIPTION
  Pensato per il Task Scheduler di Windows (vedi installa-attivita-martedi.ps1), ma si può lanciare anche a mano.
  Lavora in una copia di lavoro separata (git worktree in %LOCALAPPDATA%\nerviano-basket\aggiornamento):
  non tocca la cartella del progetto, i branch e le modifiche in corso.

  Passi: copia pulita di origin/main -> npm ci -> npm run aggiorna -> npm run valida -> npm run build
         -> commit dei soli file di data/auto/ -> schede di scouting (Claude Code da riga di comando,
         commit separato di data/manuale/scouting.json) -> push -> pull request con il report.
  Se la pipeline si ferma (403, anti-bot, dati non validi) non scrive e non pubblica nulla: lo script
  termina con errore e lo scrive nel log. Non aggira mai i blocchi.

  Le schede si aggiornano con «claude -p» (testo scritto da Claude, con l'avviso AI sul sito). Se il comando
  manca o fallisce, le schede restano com'erano e i dati vengono pubblicati comunque.

  Il merge su main resta manuale, salvo l'opzione -Unisci. Se le schede sono cambiate la PR NON si unisce
  da sola (c'è testo AI da rivedere), salvo -UnisciConSchede.

.PARAMETER Prova
  Lancia la pipeline in modalità «--prova» (legge i siti, non scrive nulla) e si ferma: niente commit né PR.

.PARAMETER Completo
  Rilegge tutta la stagione («--completo», più lento).

.PARAMETER Unisci
  Dopo la PR aspetta i controlli di GitHub e, se sono verdi, la unisce su main (il che pubblica il sito).
  Di default è spento: il CLAUDE.md prevede che il merge lo faccia Christian.

.PARAMETER SenzaSchede
  Salta l'aggiornamento delle schede di scouting.

.PARAMETER UnisciConSchede
  Con -Unisci, unisce da sola la PR anche quando contiene schede riscritte da Claude.

.PARAMETER Log
  Cartella dei log. Default: %LOCALAPPDATA%\nerviano-basket\log
#>
[CmdletBinding()]
param(
  [switch]$Prova,
  [switch]$Completo,
  [switch]$Unisci,
  [switch]$SenzaSchede,
  [switch]$UnisciConSchede,
  [string]$Log = (Join-Path $env:LOCALAPPDATA 'nerviano-basket\log')
)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$oggi = Get-Date -Format 'yyyy-MM-dd'
$base = Join-Path $env:LOCALAPPDATA 'nerviano-basket'
$wt = Join-Path $base 'aggiornamento'
New-Item -ItemType Directory -Force -Path $Log | Out-Null
$file = Join-Path $Log "aggiorna-$oggi.log"
$esito = Join-Path $Log 'ultimo-esito.txt'
Start-Transcript -Path $file -Append | Out-Null

function Scrivi([string]$m) { Write-Host ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) }

# Esegue un programma e si ferma se l'exit code non è 0.
function Esegui([string]$exe, [string[]]$argomenti) {
  & $exe @argomenti
  if ($LASTEXITCODE -ne 0) { throw "«$exe $($argomenti -join ' ')» è terminato con codice $LASTEXITCODE" }
}

# Esegue un programma ignorando output ed errori; restituisce l'exit code. (In PowerShell 5.1 con
# $ErrorActionPreference = 'Stop' lo stderr rediretto di un programma nativo diventerebbe un'eccezione.)
function Silenzioso([string]$exe, [string[]]$argomenti) {
  $prima = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { & $exe @argomenti 2>&1 | Out-Null; return $LASTEXITCODE } finally { $ErrorActionPreference = $prima }
}
function Pulisci {
  Set-Location $repo
  if (Test-Path $wt) {
    [void](Silenzioso 'git' @('worktree', 'remove', '--force', $wt))
    if (Test-Path $wt) { Remove-Item -Recurse -Force $wt -ErrorAction SilentlyContinue }
  }
  [void](Silenzioso 'git' @('worktree', 'prune'))
}

$codice = 0
$ramo = $null
try {
  Scrivi "Aggiornamento dati Nerviano Basket (Prova=$Prova, Completo=$Completo, Unisci=$Unisci)"
  foreach ($c in 'git', 'node', 'npm', 'gh') {
    if (-not (Get-Command $c -ErrorAction SilentlyContinue)) { throw "Manca «$c» nel PATH." }
  }
  Set-Location $repo
  if ((Silenzioso 'gh' @('auth', 'status')) -ne 0) { throw 'GitHub CLI non autenticato: lancia «gh auth login».' }

  # Evita di accumulare PR: se un aggiornamento dati precedente è ancora aperto, non ne apre un altro.
  if (-not $Prova) {
    $aperte = & gh pr list --state open --search 'head:dati/aggiornamento' --json 'number,headRefName' | ConvertFrom-Json
    $aperte = @($aperte | Where-Object { $_.headRefName -like 'dati/aggiornamento-*' })
    if ($aperte.Count -gt 0) {
      Scrivi ("Esiste già una PR di aggiornamento dati aperta (#{0}): la unisci o la chiudi, poi si riparte." -f $aperte[0].number)
      "OK $(Get-Date -Format s) PR precedente ancora aperta (#$($aperte[0].number)): nulla da fare" | Set-Content $esito
      return
    }
  }

  Scrivi 'Preparo una copia pulita di origin/main...'
  Esegui 'git' @('fetch', '--quiet', 'origin', 'main')
  Pulisci
  New-Item -ItemType Directory -Force -Path $base | Out-Null
  $ramo = "dati/aggiornamento-$oggi"
  if ((Silenzioso 'git' @('ls-remote', '--exit-code', '--heads', 'origin', $ramo)) -eq 0) { $ramo = "$ramo-$(Get-Date -Format 'HHmm')" }
  [void](Silenzioso 'git' @('branch', '-D', $ramo))
  Esegui 'git' @('worktree', 'add', '--no-track', '-b', $ramo, $wt, 'origin/main')
  Set-Location $wt

  Scrivi 'npm ci...'
  Esegui 'npm' @('ci', '--no-audit', '--no-fund')

  $arg = @('run', 'aggiorna', '--')
  if ($Prova) { $arg += '--prova' }
  if ($Completo) { $arg += '--completo' }
  if ($arg[-1] -eq '--') { $arg = $arg[0..($arg.Count - 2)] }
  Scrivi "Pipeline: npm $($arg -join ' ')"
  Esegui 'npm' $arg

  if ($Prova) {
    Scrivi 'Modalità prova: fine, nessun file scritto.'
    "OK $(Get-Date -Format s) prova completata" | Set-Content $esito
    return
  }

  $mod = & git status --porcelain -- data/auto
  if (-not $mod) {
    Scrivi 'Nessuna novità nei dati.'
    "OK $(Get-Date -Format s) nessuna novità" | Set-Content $esito
    return
  }
  $fuori = & git status --porcelain | Where-Object { $_ -notmatch 'data/auto/' }
  if ($fuori) { throw "La pipeline ha modificato file fuori da data/auto/: $($fuori -join '; ')" }

  Scrivi 'Validazione e build...'
  Esegui 'npm' @('run', 'valida')
  Esegui 'npm' @('run', 'build')

  Esegui 'git' @('add', 'data/auto')
  Esegui 'git' @('commit', '-m', "Aggiorna i dati da FIP e PlayBasket ($oggi)", '-m', 'Aggiornamento automatico dal PC (scripts/windows/aggiorna-settimanale.ps1).')
  # Schede di scouting: mai bloccanti per i dati. Se qualcosa va storto si torna alle schede di prima.
  $schede = 'non aggiornate'
  if (-not $SenzaSchede) {
    try {
      if (-not (Get-Command 'claude' -ErrorAction SilentlyContinue)) { throw 'Manca «claude» nel PATH.' }
      Scrivi 'Aggiorno le schede di scouting con Claude Code...'
      $prompt = Join-Path $repo 'scripts\windows\prompt-schede.md'
      $consenti = 'Read,Glob,Grep,Edit,Write,Bash(npm run valida)'
      $OutputEncoding = New-Object System.Text.UTF8Encoding($false)
      Get-Content -Raw -Encoding UTF8 $prompt | & claude -p --permission-mode acceptEdits --allowedTools $consenti --max-turns 80
      if ($LASTEXITCODE -ne 0) { throw "claude è terminato con codice $LASTEXITCODE" }
      $fuori = & git status --porcelain | Where-Object { $_ -notmatch 'data/manuale/scouting\.json' }
      if ($fuori) { throw "Claude ha modificato altri file: $($fuori -join '; ')" }
      if (& git status --porcelain -- data/manuale/scouting.json) {
        Esegui 'npm' @('run', 'valida')
        Esegui 'npm' @('run', 'build')
        Esegui 'git' @('add', 'data/manuale/scouting.json')
        Esegui 'git' @('commit', '-m', "Aggiorna le schede di scouting ($oggi)", '-m', 'Scritte da Claude Code dal PC (scripts/windows/prompt-schede.md), solo dai dati del repository.')
        $schede = 'aggiornate'
      } else { $schede = 'nessuna modifica' }
    }
    catch {
      Scrivi "Schede non aggiornate: $($_.Exception.Message)"
      [void](Silenzioso 'git' @('checkout', '--', 'data/manuale/scouting.json'))
      [void](Silenzioso 'git' @('reset', '--hard', 'HEAD'))
      $schede = "non aggiornate ($($_.Exception.Message))"
    }
  }
  Esegui 'git' @('push', '--quiet', '-u', 'origin', $ramo)

  $report = Join-Path $wt '.cache\report.md'
  $corpo = Join-Path $base 'pr-corpo.md'
  $testo = if (Test-Path $report) { Get-Content -Raw -Encoding UTF8 $report } else { "(report non disponibile)`n" }
  $testo += "`n---`nValidazione: ``npm run valida`` OK, build OK. Aggiornamento automatico dal PC.`nSchede di scouting: $schede. Se aggiornate, sono in un commit a parte, scritte da Claude Code solo dai dati del repository: da rivedere.`n"
  [System.IO.File]::WriteAllText($corpo, $testo, (New-Object System.Text.UTF8Encoding($false)))
  $url = (& gh pr create --base main --head $ramo --title "Aggiornamento dati ($oggi)" --body-file $corpo | Select-Object -Last 1)
  if ($LASTEXITCODE -ne 0) { throw 'Creazione della pull request non riuscita.' }
  Scrivi "Pull request aperta: $url"
  $numero = ($url -split '/')[-1]

  if ($Unisci) {
    Scrivi 'Attendo i controlli di GitHub...'
    $fine = (Get-Date).AddMinutes(15)
    do {
      Start-Sleep -Seconds 15
      $stato = & gh pr view $numero --json 'mergeStateStatus,statusCheckRollup' | ConvertFrom-Json
      $cr = @($stato.statusCheckRollup | Where-Object { $_.name -eq 'Controlli e build' })
      $finiti = ($cr.Count -gt 0) -and (@($cr | Where-Object { $_.status -ne 'COMPLETED' }).Count -eq 0)
    } until ($finiti -or (Get-Date) -gt $fine)
    if ($schede -eq 'aggiornate' -and -not $UnisciConSchede) {
      Scrivi 'La PR contiene schede scritte da Claude: non la unisco, resta aperta da rivedere.'
    } elseif ($finiti -and $stato.mergeStateStatus -eq 'CLEAN') {
      Esegui 'gh' @('pr', 'merge', $numero, '--merge', '--delete-branch')
      Scrivi 'PR unita: Vercel pubblica da solo.'
    } else {
      Scrivi "Controlli non verdi o PR non unibile (stato: $($stato.mergeStateStatus)): non la unisco, resta aperta."
      throw "PR #$numero non unita automaticamente."
    }
  }
  "OK $(Get-Date -Format s) PR $url" | Set-Content $esito
}
catch {
  $codice = 1
  Scrivi "ERRORE: $($_.Exception.Message)"
  "ERRORE $(Get-Date -Format s) $($_.Exception.Message) (log: $file)" | Set-Content $esito
}
finally {
  try { Pulisci } catch { }
  if ($ramo) { try { [void](Silenzioso 'git' @('branch', '-D', $ramo)) } catch { } }
  Stop-Transcript | Out-Null
}
exit $codice
