# Recued Workshop for Windows PowerShell 5.1 and PowerShell 7.
# Run from a checkout, or as the one command in README.md. Keep the caller's
# preferences, location, PATH and execution policy as they were.
& {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    if ($env:OS -ne 'Windows_NT' -or $PSVersionTable.PSVersion -lt [version]'5.1') {
        throw 'Open Windows PowerShell 5.1 or PowerShell 7 on Windows to install Workshop.'
    }
    if (-not [IO.Path]::IsPathRooted($env:LOCALAPPDATA)) { throw 'Windows did not give this account a local app folder.' }

    $target = Join-Path $env:LOCALAPPDATA 'Recued Workshop'
    $marker = '.workshop-install'
    function Test-WorkshopInstall {
        if (-not (Test-Path -LiteralPath $target)) { return $false }
        $stamp = Join-Path $target $marker
        if (-not [IO.File]::Exists($stamp) -or [IO.File]::ReadAllText($stamp) -cne 'Recued Workshop') {
            throw "The folder $target already exists. Workshop left it alone."
        }
        return $true
    }
    $updating = Test-WorkshopInstall

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $stage = Join-Path $env:LOCALAPPDATA ('rw-' + [guid]::NewGuid().ToString('N').Substring(0, 12))
    $app = Join-Path $stage 'app'
    $runtime = Join-Path $app 'runtime'

    function Get-WorkshopArchive($Url, $Name, $Sha256) {
        $zip = Join-Path $stage "$Name.zip"
        Invoke-WebRequest -UseBasicParsing -Uri $Url -OutFile $zip -TimeoutSec 180
        if ($Sha256 -and (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $Sha256) {
            throw "The $Name download did not match its SHA-256 checksum. Try again."
        }
        [System.IO.Compression.ZipFile]::ExtractToDirectory($zip, (Join-Path $stage $Name))
    }

    # Windows can hold what has just run for a few seconds: a virus scanner does, and so does a PC
    # with an ARM chip that translates it. Until then its folder cannot move.
    function Move-WorkshopFolder($From, $To) {
        for ($pause = 50; ; $pause *= 2) {
            try { [IO.Directory]::Move($From, $To); return }
            catch { if ($pause -gt 6400) { throw } }
            Start-Sleep -Milliseconds $pause
        }
    }

    # Use npm from the same distribution as node.exe. Calling its JS directly
    # works with scripts disabled, even when a different npm.ps1 is on PATH.
    $npm = 'node_modules\npm\bin\npm-cli.js'
    function Get-WorkshopNode {
        $system = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($system) {
            $folder = Split-Path -Parent $system.Source
            if (Test-Path -LiteralPath (Join-Path $folder $npm) -PathType Leaf) {
                $version = & $system.Source --version
                if ($LASTEXITCODE -eq 0 -and $version -match '^v24\.\d+\.\d+$') {
                    Write-Host "Using Node.js $version."
                    return $folder
                }
            }
        }

        # Only Workshop uses this copy. Keep node.exe and the license together.
        $arch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
        $version = '24.24.0'
        $hashes = @{
            x64   = '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'
            arm64 = 'e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f'
        }
        $kind = switch ($arch) {
            'AMD64' { 'x64' }
            'ARM64' { 'arm64' }
            default { throw 'Workshop needs 64-bit Windows on x64 or ARM64.' }
        }
        $name = "node-v$version-win-$kind"
        Write-Host "Getting Node.js $version for Workshop from nodejs.org."
        Get-WorkshopArchive "https://nodejs.org/dist/v$version/$name.zip" 'node' $hashes[$kind]
        $folder = Join-Path (Join-Path $stage 'node') $name
        [void][IO.Directory]::CreateDirectory($runtime)
        foreach ($file in 'node.exe', 'LICENSE') {
            Copy-Item -LiteralPath (Join-Path $folder $file) -Destination $runtime
        }
        return $folder
    }

    [void][IO.Directory]::CreateDirectory($app)
    try {
        $source = $PSScriptRoot
        if (-not $source -or -not (Test-Path -LiteralPath (Join-Path $source 'workshop.cmd'))) {
            Write-Host 'Getting Recued Workshop from github.com/recued/recued-workshop.'
            Get-WorkshopArchive 'https://codeload.github.com/recued/recued-workshop/zip/refs/heads/main' 'workshop'
            $source = Join-Path $stage 'workshop\recued-workshop-main'
        }

        # Copy just the application, never a checkout's node_modules or settings.
        foreach ($part in 'app', 'industries', 'shared', 'package.json', 'package-lock.json', 'workshop.cmd', 'LICENSE', 'THIRD-PARTY.md', 'README.md') {
            Copy-Item -LiteralPath (Join-Path $source $part) -Destination $app -Recurse
        }
        $package = Get-Content -LiteralPath (Join-Path $app 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($package.name -ne 'recued-workshop' -or $package.engines.node -ne '24.x') {
            throw 'This copy of Workshop is not for Node.js 24.x. Get the current installer and try again.'
        }

        $folder = Get-WorkshopNode
        $node = Join-Path $folder 'node.exe'
        Push-Location -LiteralPath $app
        try {
            Write-Host 'Installing and checking the packages Workshop needs.'
            & $node (Join-Path $folder $npm) ci --omit=dev --include=optional --ignore-scripts --no-audit --no-fund --no-update-notifier
            if ($LASTEXITCODE -ne 0) { throw 'npm could not install the packages. Check the message above and try again.' }
            & $node --input-type=module -e "import './app/server/main.mjs'; import {readKits} from './app/server/kits.mjs'; if (!(await readKits()).length) process.exit(1)"
            if ($LASTEXITCODE -ne 0) { throw 'Workshop could not load its packages and industries.' }
        } finally {
            Pop-Location
        }

        # All downloads and checks finish before an earlier installation moves.
        # Preserve that folder, including anything the owner may have put in it.
        [IO.File]::WriteAllText((Join-Path $app $marker), 'Recued Workshop')
        $previous = $null
        if ($updating -and (Test-WorkshopInstall)) {
            $previous = "$target before $(Get-Date -Format yyyyMMdd-HHmmss)"
            try { Move-WorkshopFolder $target $previous }
            catch { throw "Close Workshop with .\workshop.cmd stop, leave its folder and try again. $($_.Exception.Message)" }
        }
        try {
            Move-WorkshopFolder $app $target
        } catch {
            if ($previous) { Move-WorkshopFolder $previous $target }
            throw
        }
        if ($previous) { Write-Host "The earlier copy is in $previous." }
        $privateNode = Join-Path $target 'runtime\node.exe'
        if (Test-Path -LiteralPath $privateNode -PathType Leaf) { $node = $privateNode }
    } finally {
        Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
    }

    Write-Host "Workshop is in $target. Use .\workshop.cmd manager there to open Workshop Manager."
    # Workshop finds recued.exe on PATH or in its install folder. When Recued
    # runs elsewhere, the same page asks for its address and a pairing code.
    & $node (Join-Path $target 'app\server\main.mjs') --manager
    if ($LASTEXITCODE -ne 0) { throw 'Workshop did not start. Check the message above.' }
}
