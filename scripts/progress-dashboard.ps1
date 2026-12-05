# ORBIT - live development progress dashboard (Windows PowerShell 5.1+).
# Always fits ONE screen: lines are clipped to the window width and sections
# are trimmed (journal first) to the window height, so it never scrolls.
# Data: ../progress.json (updated via scripts/progress.mjs), git, processes.
# ASCII-only source on purpose; glyphs are built from code points.

param([int]$RefreshSeconds = 2)

$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$Host.UI.RawUI.WindowTitle = 'ORBIT - Progress'
$root = Split-Path -Parent $PSScriptRoot
$progressFile = Join-Path $root 'progress.json'

$CHECK = [char]0x2713; $PLAY = [char]0x25B6; $DOT = [char]0x00B7
$FULL = [char]0x2588; $LIGHT = [char]0x2591; $LINE = [char]0x2500; $BULLET = [char]0x25CF; $ELL = [char]0x2026

$E = [char]27
function C($code, $text) { "$E[${code}m$text$E[0m" }
$gray = '90'; $white = '97'; $green = '92'; $amber = '93'; $red = '91'; $blue = '94'; $cyan = '96'; $bold = '1'
$ansiRx = [regex]"$E\[[0-9;?]*[A-Za-z]"

# Clip a line to $max visible characters, keeping ANSI codes intact.
function Clip([string]$line, [int]$max) {
  $plain = $ansiRx.Replace($line, '')
  if ($plain.Length -le $max) { return $line }
  $sb = New-Object System.Text.StringBuilder; $vis = 0; $i = 0
  while ($i -lt $line.Length -and $vis -lt ($max - 1)) {
    $m = $ansiRx.Match($line, $i)
    if ($m.Success -and $m.Index -eq $i) { [void]$sb.Append($m.Value); $i += $m.Length; continue }
    [void]$sb.Append($line[$i]); $vis++; $i++
  }
  return $sb.ToString() + $ELL + "$E[0m"
}

function Bar([double]$ratio, [int]$width, [string]$color = $green) {
  $n = [int][Math]::Round([Math]::Max(0, [Math]::Min(1, $ratio)) * $width)
  (C $color ([string]$FULL * $n)) + (C $gray ([string]$LIGHT * ($width - $n)))
}

function Dur([double]$minutes) {
  if ($minutes -lt 1) { return '<1 min' }
  $m = [int][Math]::Round($minutes)
  if ($m -lt 60) { return "$m min" }
  return ('{0}h {1:00}m' -f [int][Math]::Floor($m / 60), ($m % 60))
}
function Since($iso) { if (-not $iso) { return 0 }; try { ((Get-Date) - [DateTime]::Parse($iso)).TotalMinutes } catch { 0 } }
function Between($a, $b) { try { ([DateTime]::Parse($b) - [DateTime]::Parse($a)).TotalMinutes } catch { 0 } }
function Remain($tasks) {
  $r = 0
  foreach ($x in $tasks) { if ($x.s -eq 'todo') { $r += [double]$x.m } elseif ($x.s -eq 'active') { $r += [double]$x.m * 0.5 } }
  return $r
}
function Mark($s) { switch ($s) { 'done' { C $green $CHECK } 'active' { C $amber $PLAY } default { C $gray $DOT } } }

function Draw {
  $W = [Math]::Max(60, $Host.UI.RawUI.WindowSize.Width - 1)
  $H = [Math]::Max(15, $Host.UI.RawUI.WindowSize.Height)
  $data = $null
  try { $data = Get-Content $progressFile -Raw -Encoding UTF8 | ConvertFrom-Json } catch {}
  $rule = '  ' + (C $gray ([string]$LINE * [Math]::Min($W - 4, 120)))

  $top = New-Object System.Collections.Generic.List[string]
  $top.Add('  ' + (C "$bold;$white" 'O R B I T') + '   ' + (C $gray 'ONE WORKSPACE. EVERY AGENT. TOTAL CONTROL.') + '    ' + (C $gray ('{0:HH:mm:ss}' -f (Get-Date))))
  $top.Add($rule)

  $body = New-Object System.Collections.Generic.List[string]
  $journal = @()
  if ($null -eq $data) {
    $body.Add('  ' + (C $amber 'Se citeste progress.json...'))
  } else {
    $all = @($data.phases | ForEach-Object { $_.tasks })
    $doneAll = @($all | Where-Object { $_.s -eq 'done' }).Count
    $ratioAll = if ($all.Count) { $doneAll / $all.Count } else { 0 }
    $top.Add('  ' + (C $bold 'TOTAL ') + (Bar $ratioAll 30) + ' ' + (C "$bold;$white" ('{0}%' -f [int]($ratioAll * 100))) +
      (C $gray (' {0}/{1} task-uri' -f $doneAll, $all.Count)) + (C $gray '  lucrat ') + (C $white (Dur (Since $data.startedAt))) +
      (C $gray '  ramas ~') + (C $cyan (Dur (Remain $all))))
    $top.Add('')

    # NOW
    if ($data.now) {
      $n = $data.now
      $steps = @($n.steps)
      $sd = @($steps | Where-Object { $_.s -eq 'done' }).Count
      $body.Add('  ' + (C "$bold;$amber" "$PLAY ACUM ") + (C "$bold;$white" $n.task) + (C $gray ('  (de ' + (Dur (Since $n.since)) + ')')))
      if ($n.detail) { $body.Add('    ' + (C $gray $n.detail)) }
      if ($steps.Count) {
        $body.Add('    ' + (Bar ($sd / $steps.Count) 16 $amber) + (C $gray (' pas {0}/{1}' -f [Math]::Min($sd + 1, $steps.Count), $steps.Count)))
        # Compact step list: last done step, current, next two.
        $cur = [Array]::FindIndex($steps, [Predicate[object]] { param($x) $x.s -ne 'done' })
        if ($cur -lt 0) { $cur = $steps.Count }
        $from = [Math]::Max(0, $cur - 1); $to = [Math]::Min($steps.Count - 1, $cur + 2)
        $line = '    '
        for ($i = $from; $i -le $to; $i++) { $line += (Mark $steps[$i].s) + ' ' + $(if ($steps[$i].s -eq 'active') { C $white $steps[$i].t } else { C $gray $steps[$i].t }) + '   ' }
        $body.Add($line)
      }
      $body.Add('')
    }

    # PHASES — one line each; tasks only for the phase being worked on most.
    $body.Add('  ' + (C $bold 'ETAPE'))
    $focus = $data.phases | Where-Object { @($_.tasks | Where-Object { $_.s -eq 'active' }).Count -gt 0 } | Select-Object -First 1
    foreach ($p in $data.phases) {
      $t = @($p.tasks); $d = @($t | Where-Object { $_.s -eq 'done' }).Count
      $act = @($t | Where-Object { $_.s -eq 'active' }).Count -gt 0
      $ratio = if ($t.Count) { $d / $t.Count } else { 0 }
      if ($ratio -ge 1) {
        $ic = C $green $CHECK; $col = $green
        $info = 'gata' + $(if ($p.startedAt -and $p.finishedAt) { ' in ' + (Dur (Between $p.startedAt $p.finishedAt)) } else { '' })
      } elseif ($act -or $d -gt 0) {
        $ic = C $amber $PLAY; $col = $amber
        $info = 'mai are ~' + (Dur (Remain $t))
      } else {
        $ic = C $gray $DOT; $col = $gray
        $info = 'urmeaza, ~' + (Dur (Remain $t))
      }
      $body.Add('  ' + $ic + ' ' + (C $col ('{0,-34}' -f $p.name)) + ' ' + (Bar $ratio 12) + ' ' + (C $white ('{0}/{1}' -f $d, $t.Count)) + '  ' + (C $gray $info))
      if ($p -eq $focus) {
        foreach ($task in @($t | Where-Object { $_.s -ne 'done' })) { $body.Add('       ' + (Mark $task.s) + ' ' + $(if ($task.s -eq 'active') { C $white $task.t } else { C $gray $task.t })) }
      }
    }

    if ($data.next) {
      $body.Add('')
      $body.Add('  ' + (C $bold 'URMEAZA  ') + (C $gray ((@($data.next | Select-Object -First 3) | ForEach-Object { $_ }) -join '  |  ')))
    }
    $journal = @($data.log)
  }

  # Footer: runtime + last commit
  $foot = New-Object System.Collections.Generic.List[string]
  $foot.Add($rule)
  $app = Get-Process orbit | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  $vite = Get-NetTCPConnection -LocalPort 1420 -State Listen
  $building = Get-Process rustc | Select-Object -First 1
  $appTxt = if ($building) { C $amber "$BULLET se compileaza" } elseif ($app) { C $green "$BULLET ruleaza" } else { C $red "$BULLET oprita" }
  $viteTxt = if ($vite) { C $green "$BULLET activ" } else { C $gray "$BULLET oprit" }
  Push-Location $root
  $dirty = @(git status --porcelain 2>$null).Count
  $last = git log -1 --pretty=format:'%h %cr: %s' 2>$null
  Pop-Location
  $foot.Add('  ' + (C $gray 'ORBIT ') + $appTxt + (C $gray '   Vite ') + $viteTxt + (C $gray "   Git: $dirty fisiere necomise   ultimul commit ") + (C $blue $last))

  # Journal gets whatever rows remain.
  $free = $H - 1 - $top.Count - $body.Count - $foot.Count - 2
  if ($free -ge 2 -and $journal.Count) {
    $body.Add('')
    $body.Add('  ' + (C $bold 'JURNAL'))
    foreach ($l in @($journal | Select-Object -First ([Math]::Min($free - 1, 10)))) {
      $time = try { ([DateTime]::Parse($l.at)).ToString('HH:mm') } catch { '--:--' }
      $body.Add('    ' + (C $gray $time) + '  ' + $l.t)
    }
  }

  $lines = @($top) + @($body) + @('') + @($foot)
  if ($lines.Count -gt ($H - 1)) { $lines = $lines[0..($H - 2)] }
  $out = ($lines | ForEach-Object { (Clip $_ $W) + "$E[K" }) -join "`n"
  [Console]::Write("$E[H" + $out + "$E[J")
}

$lastSize = ''
[Console]::Write("$E[?25l$E[2J")
try {
  while ($true) {
    $size = "$($Host.UI.RawUI.WindowSize.Width)x$($Host.UI.RawUI.WindowSize.Height)"
    if ($size -ne $lastSize) { [Console]::Write("$E[2J"); $lastSize = $size }
    Draw
    Start-Sleep -Seconds $RefreshSeconds
  }
} finally {
  [Console]::Write("$E[?25h")
}
