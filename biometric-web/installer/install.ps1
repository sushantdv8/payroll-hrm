# Biometric Attendance installer (per user, no administrator rights needed).
# Program : %LOCALAPPDATA%\Programs\BiometricAttendance
# Data    : %LOCALAPPDATA%\BiometricAttendance   (kept on reinstall / update)
param([switch]$Test, [string]$TestRoot)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, System.IO.Compression.FileSystem
$title = 'Biometric Attendance Setup'
# -Test installs into -TestRoot without dialogs, shortcuts on the real desktop or registry entries (used to check the setup).
function Show($text, $buttons = 'OK', $icon = 'Information') { if ($Test) { Write-Host $text; if ($buttons -eq 'YesNo') { return 'No' }; return 'OK' }; [System.Windows.Forms.MessageBox]::Show($text, $title, $buttons, $icon) }
$local = if ($Test) { $TestRoot } else { $env:LOCALAPPDATA }

try {
  if (-not [Environment]::Is64BitOperatingSystem) { Show 'Biometric Attendance needs 64-bit Windows 10 or 11.' 'OK' 'Error' | Out-Null; exit 1 }
  if ([Environment]::OSVersion.Version.Major -lt 10) { Show 'Biometric Attendance needs Windows 10 or Windows 11.' 'OK' 'Error' | Out-Null; exit 1 }

  $here = Split-Path -Parent $MyInvocation.MyCommand.Path
  $zip = Join-Path $here 'payload.zip'
  $dest = Join-Path $local 'Programs\BiometricAttendance'
  $data = Join-Path $local 'BiometricAttendance'
  $update = Test-Path (Join-Path $data 'biometric.sqlite')
  $msg = if ($update) { "Biometric Attendance will be updated.`n`nDownloaded punches and machine settings in $data are kept.`n`nContinue?" } else { "Biometric Attendance will be installed on this computer.`n`nProgram: $dest`nData: $data`n`nIt downloads attendance from the eSSL / ZKTeco machines of the office (port 4370; the machines come with this setup, more can be added in the app). Install it on a PC that is on the same network as the machines.`n`nContinue?" }
  if ((Show $msg 'OKCancel' 'Question') -ne 'OK') { exit 0 }

  $form = $null; $label = $null
  if (-not $Test) {
    $form = New-Object System.Windows.Forms.Form; $form.Text = $title; $form.Width = 440; $form.Height = 140; $form.StartPosition = 'CenterScreen'; $form.FormBorderStyle = 'FixedDialog'; $form.ControlBox = $false; $form.TopMost = $true
    $label = New-Object System.Windows.Forms.Label; $label.AutoSize = $false; $label.Dock = 'Fill'; $label.TextAlign = 'MiddleCenter'; $label.Font = New-Object System.Drawing.Font('Segoe UI', 10); $form.Controls.Add($label)
    $form.Show(); [System.Windows.Forms.Application]::DoEvents()
  }
  function Step($text) { Write-Host $text; if ($label) { $label.Text = "Installing Biometric Attendance...`n`n$text"; $form.Refresh(); [System.Windows.Forms.Application]::DoEvents() } }
  Step 'Preparing'

  # Stop a running copy of the program before replacing its files: the program's own node.exe, Punch Sync, the black window (cmd) of "Biometric Attendance", and any other
  # process that runs from the program folder (Payroll Workspace may have started the app with its own node.exe).
  function Stop-Running {
    Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessId -ne $PID -and (($_.ExecutablePath -and $_.ExecutablePath.StartsWith($dest, [StringComparison]::OrdinalIgnoreCase)) -or ($_.CommandLine -and $_.CommandLine.IndexOf($dest, [StringComparison]::OrdinalIgnoreCase) -ge 0)) } |
      ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Get-Process node -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($dest, [StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force -ErrorAction SilentlyContinue
  }
  # Puts the new folder in place of the old one. If something still holds the old folder (a window opened inside it, a program that cannot be stopped), the new files are copied
  # over the old ones instead; a file that is running is renamed first (Windows allows that), so "the file is being used by another process" does not stop the setup.
  function Replace-Folder($from, $to) {
    for ($i = 0; $i -lt 4; $i++) {
      try { if (Test-Path -LiteralPath $to) { Remove-Item -LiteralPath $to -Recurse -Force -ErrorAction Stop }; Move-Item -LiteralPath $from -Destination $to -ErrorAction Stop; return } catch { Stop-Running; Start-Sleep -Seconds 1 }
    }
    New-Item -ItemType Directory -Force $to | Out-Null
    foreach ($f in Get-ChildItem -LiteralPath $from -Recurse -File) {
      $target = Join-Path $to $f.FullName.Substring($from.Length).TrimStart('\'); New-Item -ItemType Directory -Force (Split-Path -Parent $target) | Out-Null
      try { Copy-Item -LiteralPath $f.FullName -Destination $target -Force -ErrorAction Stop }
      catch { Rename-Item -LiteralPath $target -NewName ($f.Name + '.old' + [Guid]::NewGuid().ToString('N').Substring(0, 6)) -ErrorAction Stop; Copy-Item -LiteralPath $f.FullName -Destination $target -Force -ErrorAction Stop }
    }
    Get-ChildItem -LiteralPath $to -Recurse -File -Filter '*.old??????' -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
  }
  Stop-Running
  Start-Sleep -Seconds 1

  $work = Join-Path $env:TEMP ('BiometricAttendanceSetup_' + [Guid]::NewGuid().ToString('N'))
  Step 'Unpacking files'
  [System.IO.Compression.ZipFile]::ExtractToDirectory($zip, $work)
  Step 'Copying the program'
  $src = Join-Path $work 'BiometricAttendance'
  New-Item -ItemType Directory -Force $dest, $data | Out-Null
  foreach ($dir in 'node', 'app', 'sync') {
    if (-not (Test-Path (Join-Path $src $dir))) { continue }
    Replace-Folder (Join-Path $src $dir) (Join-Path $dest $dir)
  }
  foreach ($file in 'Biometric Attendance.cmd', 'uninstall.ps1', 'README.txt', 'app.ico') { Copy-Item -LiteralPath (Join-Path $src $file) -Destination $dest -Force }
  Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue

  Step 'Creating shortcuts'
  # The console window starts minimised; closing it stops the program.
  $shell = New-Object -ComObject WScript.Shell
  $icon = Join-Path $dest 'app.ico'
  $links = if ($Test) { @((Join-Path $local 'Biometric Attendance.lnk')) } else { @((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Biometric Attendance.lnk'), (Join-Path ([Environment]::GetFolderPath('Programs')) 'Biometric Attendance.lnk')) }
  foreach ($path in $links) {
    $lnk = $shell.CreateShortcut($path)
    $lnk.TargetPath = Join-Path $env:SystemRoot 'System32\cmd.exe'
    $lnk.Arguments = '/c ""' + (Join-Path $dest 'Biometric Attendance.cmd') + '""'
    $lnk.WorkingDirectory = $dest
    $lnk.WindowStyle = 7
    $lnk.IconLocation = "$icon,0"
    $lnk.Description = 'Biometric Attendance - download punches from the eSSL machines'
    $lnk.Save()
  }

  # Punch Sync (the sync folder is part of the setup made for an office with a server): starts by itself when this Windows user signs in, and starts Biometric Attendance too.
  $sync = Join-Path $dest 'sync'
  $hasSync = Test-Path (Join-Path $sync 'punch-sync.mjs')
  $syncReady = Test-Path (Join-Path $sync 'punch-sync.json')
  if ($hasSync -and -not $Test) {
    Step 'Setting up Punch Sync'
    & (Join-Path $dest 'node\node.exe') --no-warnings (Join-Path $sync 'punch-sync.mjs') --install-startup | Out-Null
  }

  # Entry in Settings > Apps so it can be uninstalled normally.
  if (-not $Test) {
    $key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\BiometricAttendance'
    New-Item -Path $key -Force | Out-Null
    $size = [int]((Get-ChildItem $dest -Recurse -File | Measure-Object Length -Sum).Sum / 1KB)
    $values = @{ DisplayName = 'Biometric Attendance'; DisplayVersion = '1.0.0'; Publisher = 'Biometric Attendance'; InstallLocation = $dest; DisplayIcon = "$icon";
      UninstallString = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$dest\uninstall.ps1`""; NoModify = 1; NoRepair = 1; EstimatedSize = $size }
    foreach ($k in $values.Keys) { $type = if ($values[$k] -is [int]) { 'DWord' } else { 'String' }; New-ItemProperty -Path $key -Name $k -Value $values[$k] -PropertyType $type -Force | Out-Null }
  }

  if ($form) { $form.Close(); $form.Dispose(); $form = $null }
  if ($hasSync -and $syncReady -and -not $Test) {
    Start-Process -FilePath (Join-Path $sync 'Start Punch Sync.cmd') -ArgumentList '--quiet' -WorkingDirectory $sync -WindowStyle Minimized
    Show "Biometric Attendance is installed.`n`nPunch Sync is running: the machines are downloaded and their punches are sent to the server by themselves, now and every time this computer starts and you sign in to Windows. Nothing else to do." 'OK' 'Information' | Out-Null
  } elseif ((Show "Biometric Attendance is installed.`n`nOpen it from the 'Biometric Attendance' icon on the desktop.`n`nStart it now?" 'YesNo' 'Information') -eq 'Yes') {
    Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\cmd.exe') -ArgumentList ('/c ""' + (Join-Path $dest 'Biometric Attendance.cmd') + '""') -WorkingDirectory $dest -WindowStyle Minimized
  }
} catch {
  if ($form) { $form.Close() }
  Show ("Setup could not finish:`n`n" + $_.Exception.Message) 'OK' 'Error' | Out-Null
  exit 1
}
