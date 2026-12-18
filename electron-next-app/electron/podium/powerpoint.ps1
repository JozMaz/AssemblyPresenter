$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class PodiumUser32 {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
}
'@

$utf8 = New-Object System.Text.UTF8Encoding($false)
$stdout = [Console]::OpenStandardOutput()
$stdin = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)

$script:lastState = ''
$script:export = $null
$script:hiddenKey = ''
$script:hidden = [System.Collections.ArrayList]::new()
$script:hiddenAt = [DateTime]::MinValue

function Send($message) {
  $line = ($message | ConvertTo-Json -Compress -Depth 6) + "`n"
  $bytes = $utf8.GetBytes($line)
  $stdout.Write($bytes, 0, $bytes.Length)
  $stdout.Flush()
}

function Get-PowerPoint {
  try {
    return [Runtime.InteropServices.Marshal]::GetActiveObject('PowerPoint.Application')
  } catch {
    return $null
  }
}

function Release($obj) {
  if ($null -ne $obj) {
    try { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($obj) } catch {}
  }
}

function Get-ShowWindow($app) {
  if ($app.SlideShowWindows.Count -lt 1) { return $null }
  return $app.SlideShowWindows.Item(1)
}

function Get-Hidden($pres, [string]$key) {
  $fresh = ([DateTime]::UtcNow - $script:hiddenAt).TotalSeconds -lt 3
  if ($script:hiddenKey -eq $key -and $fresh) { return ,$script:hidden }
  $list = [System.Collections.ArrayList]::new()
  foreach ($slide in $pres.Slides) {
    if ([int]$slide.SlideShowTransition.Hidden -eq -1) { [void]$list.Add([int]$slide.SlideIndex) }
  }
  $script:hidden = $list
  $script:hiddenKey = $key
  $script:hiddenAt = [DateTime]::UtcNow
  return ,$list
}

function Read-State {
  $msg = [ordered]@{ type = 'state'; open = [System.Collections.ArrayList]::new(); show = $null; foreground = $false }
  $processes = @(Get-Process -Name POWERPNT -ErrorAction SilentlyContinue)
  if ($processes.Count -eq 0) { return $msg }

  $app = Get-PowerPoint
  if ($null -ne $app) {
    try {
      foreach ($p in $app.Presentations) {
        $full = [string]$p.FullName
        $modified = ''
        if ([string]$p.Path) {
          try { $modified = [string](Get-Item -LiteralPath $full).LastWriteTimeUtc.Ticks } catch {}
        }
        [void]$msg.open.Add([ordered]@{ file = $full; name = [string]$p.Name; modified = $modified; count = [int]$p.Slides.Count })
      }
      $win = Get-ShowWindow $app
      if ($null -ne $win) {
        $view = $win.View
        $pres = $win.Presentation
        $file = [string]$pres.FullName
        $count = [int]$pres.Slides.Count
        $show = [ordered]@{
          file = $file
          name = [string]$pres.Name
          count = $count
          state = [int]$view.State
          current = 0
          click = 0
          clicks = 0
          hidden = (Get-Hidden $pres ("{0}|{1}" -f $file, $count))
        }
        try { $show.current = [int]$view.Slide.SlideIndex } catch {}
        try {
          $show.click = [int]$view.GetClickIndex()
          $show.clicks = [int]$view.GetClickCount()
        } catch {}
        $msg.show = $show
      }
    } catch {
      return $null
    } finally {
      Release $app
    }
  }

  $foreground = [uint32]0
  [void][PodiumUser32]::GetWindowThreadProcessId([PodiumUser32]::GetForegroundWindow(), [ref]$foreground)
  foreach ($proc in $processes) {
    if ($proc.Id -eq $foreground) { $msg.foreground = $true }
  }
  return $msg
}

function Poll([bool]$force) {
  $state = Read-State
  if ($null -eq $state) { return }
  $encoded = $state | ConvertTo-Json -Compress -Depth 6
  if (-not $force -and $encoded -eq $script:lastState) { return }
  $script:lastState = $encoded
  Send $state
}

function Finish-Export([bool]$ok, [int]$count) {
  $job = $script:export
  $script:export = $null
  Send @{ type = 'exported'; file = $job.file; dir = $job.dir; ok = $ok; count = $count }
}

function Export-Step {
  $job = $script:export
  $app = Get-PowerPoint
  if ($null -eq $app) {
    Finish-Export $false 0
    return
  }
  try {
    $pres = $null
    foreach ($p in $app.Presentations) {
      if ([string]$p.FullName -eq $job.file) { $pres = $p; break }
    }
    if ($null -eq $pres) {
      Finish-Export $false 0
      return
    }
    $count = [int]$pres.Slides.Count
    if ($job.next -le $count) {
      $width = [double]$pres.PageSetup.SlideWidth
      $height = [double]$pres.PageSetup.SlideHeight
      $pixels = [int][Math]::Max(1, [Math]::Round($job.width * $height / $width))
      $target = Join-Path $job.dir ('{0}.png' -f $job.next)
      $pres.Slides.Item($job.next).Export($target, 'PNG', $job.width, $pixels)
      $job.next = $job.next + 1
    }
    if ($job.next -gt $count) { Finish-Export $true $count }
  } catch {
    $job.failures = $job.failures + 1
    if ($job.failures -gt 40) { Finish-Export $false 0 }
  } finally {
    Release $app
  }
}

function Start-Export($cmd) {
  $dir = [string]$cmd.dir
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $script:export = @{ file = [string]$cmd.file; dir = $dir; width = [int]$cmd.width; next = 1; failures = 0 }
}

function Invoke-PodiumCommand([string]$line) {
  try {
    $cmd = $line | ConvertFrom-Json
  } catch {
    return
  }
  if ($cmd.cmd -eq 'quit') { exit 0 }
  if ($cmd.cmd -eq 'export') {
    try { Start-Export $cmd } catch { Send @{ type = 'exported'; file = [string]$cmd.file; dir = [string]$cmd.dir; ok = $false; count = 0 } }
    return
  }
  $app = Get-PowerPoint
  if ($null -eq $app) { return }
  try {
    $win = Get-ShowWindow $app
    if ($null -eq $win) { return }
    switch ([string]$cmd.cmd) {
      'next' { $win.View.Next() }
      'prev' { $win.View.Previous() }
      'goto' { $win.View.GotoSlide([int]$cmd.slide) }
    }
  } catch {
    Send @{ type = 'error'; message = [string]$_.Exception.Message }
  } finally {
    Release $app
  }
}

Send @{ type = 'ready' }
$pending = $stdin.ReadLineAsync()
while ($true) {
  $wait = 250
  if ($null -ne $script:export) { $wait = 0 }
  $force = $false
  try {
    $arrived = $pending.Wait($wait)
  } catch {
    break
  }
  if ($arrived) {
    $line = $pending.Result
    if ($null -eq $line) { break }
    $pending = $stdin.ReadLineAsync()
    Invoke-PodiumCommand $line
    $force = $true
  }
  if ($null -ne $script:export) { Export-Step }
  Poll $force
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}
