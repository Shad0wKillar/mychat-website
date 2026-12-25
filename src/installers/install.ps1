# Installs or updates MyChat on Windows:
#   irm {{SITE}}/install.ps1 | iex
# It downloads the installer for this computer, checks it, and runs it.
& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

  $downloads = '{{DOWNLOADS}}'
  if ($env:MYCHAT_DOWNLOADS) { $downloads = $env:MYCHAT_DOWNLOADS }
  if (-not $downloads) { throw 'There is no published version of MyChat yet.' }

  # PROCESSOR_ARCHITECTURE describes this PowerShell, which can be emulated. The registry value is the computer's own.
  $machine = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Environment').PROCESSOR_ARCHITECTURE
  switch ($machine) {
    'AMD64' { $arch = 'x64' }
    'ARM64' { $arch = 'arm64' }
    default { throw "There is no version of MyChat for this processor ($machine)." }
  }

  $name = "MyChat-win-$arch.exe"
  $work = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid())
  New-Item -ItemType Directory $work | Out-Null
  try {
    Write-Host "Downloading $name"
    $file = Join-Path $work $name
    $sums = Join-Path $work 'SHA256SUMS'
    Invoke-WebRequest -UseBasicParsing "$downloads/SHA256SUMS" -OutFile $sums
    Invoke-WebRequest -UseBasicParsing "$downloads/$name" -OutFile $file
    $line = Get-Content $sums | Where-Object { ($_ -split '\s+')[1] -eq $name }
    if (-not $line) { throw "$name is not in the list of checksums." }
    if ((Get-FileHash $file -Algorithm SHA256).Hash -ne ($line -split '\s+')[0]) {
      throw 'The download is damaged. Try again.'
    }
    Write-Host 'Installing'
    # Not -Wait, which also waits for the app that the installer opens at the end.
    $installer = Start-Process $file -PassThru
    # Without this, PowerShell 5.1 can lose the exit code.
    $null = $installer.Handle
    $installer.WaitForExit()
    if ($installer.ExitCode -ne 0) { throw "The installer stopped with code $($installer.ExitCode)." }
    Write-Host 'MyChat is installed. Open it from the Start menu.'
  } finally {
    Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
  }
}
