param([string]$Machine = 'chronicledesk-search')
$ErrorActionPreference = 'Stop'
$podman = (Get-Command podman.exe -ErrorAction SilentlyContinue).Source
if (!$podman) {
    $podman = @("$env:ProgramFiles\RedHat\Podman\podman.exe", "$env:LOCALAPPDATA\Programs\Podman\podman.exe") |
        Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
}
if (!$podman) { throw 'Install Podman for Windows before starting SearXNG.' }
function Invoke-Podman {
    & $podman @args
    if ($LASTEXITCODE -ne 0) { throw "Podman command failed with exit code $LASTEXITCODE." }
}
$machines = Invoke-Podman machine list --format json | ConvertFrom-Json
$vm = $machines | Where-Object Name -eq $Machine
if (!$vm) { throw "Podman machine '$Machine' does not exist. See research/README.md." }
if (!$vm.Running) { Invoke-Podman machine start $Machine }
$container = 'chronicledesk-searxng'
$items = Invoke-Podman --connection $Machine ps -a --format json | ConvertFrom-Json
$existing = $items | Where-Object { $_.Names -contains $container }
if (!$existing) {
    $env:SEARXNG_SECRET = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    try {
        Invoke-Podman --connection $Machine create --name $container --label org.chronicledesk.service=searxng --publish 127.0.0.1:8888:8080 --env SEARXNG_SECRET --volume chronicledesk-searxng-cache:/var/cache/searxng docker.io/searxng/searxng:latest | Out-Null
    } finally { Remove-Item Env:\SEARXNG_SECRET -ErrorAction SilentlyContinue }
} elseif ($existing.Labels.'org.chronicledesk.service' -ne 'searxng') {
    throw "A different container already uses '$container'. It was not changed."
}
if (!$existing -or $existing.State -ne 'running') {
    $settings = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'settings.yml')).Path
    Invoke-Podman --connection $Machine cp $settings "${container}:/etc/searxng/settings.yml"
    Invoke-Podman --connection $Machine start $container | Out-Null
}
for ($i=0; $i -lt 35; $i++) {
    $probe = curl.exe --silent --max-time 1 --output NUL --write-out '%{http_code}' http://127.0.0.1:8888/healthz
    if ($probe -eq '200') { Write-Output 'SearXNG is running at http://127.0.0.1:8888'; exit 0 }
    Start-Sleep -Milliseconds 400
}
Invoke-Podman --connection $Machine logs --tail 25 $container
throw 'SearXNG did not become ready on 127.0.0.1:8888.'
