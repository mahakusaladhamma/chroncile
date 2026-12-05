
param(
  [Parameter(Mandatory=$true)][string]$Executable,
  [Parameter(Mandatory=$true)][System.Net.IPAddress]$LanAddress
)
$ErrorActionPreference = 'Stop'
$tool = (Resolve-Path -LiteralPath $Executable).Path
$socket = [System.Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
$socket.Start()
$port = ([Net.IPEndPoint]$socket.LocalEndpoint).Port
$socket.Stop()
$loopbackUrl = "http://127.0.0.1:$port"
$lanUrl = "http://$($LanAddress.IPAddressToString):$port"
$handler = [Net.Http.HttpClientHandler]::new()
$handler.UseProxy = $false
$http = [Net.Http.HttpClient]::new($handler)
$http.Timeout = [TimeSpan]::FromSeconds(2)
$local = $null
$lan = $null
function Read-WhenReady($process, $url) {
  for ($i=0; $i -lt 80; $i++) {
    if ($process.HasExited) { throw "ChronicleDesk exited with $($process.ExitCode)." }
    try { return $http.GetStringAsync($url).GetAwaiter().GetResult() } catch {}
    Start-Sleep -Milliseconds 250
  }
  throw "ChronicleDesk did not respond at $url."
}
try {
  $local = Start-Process -FilePath $tool -ArgumentList @('--serve-only', $port) -WindowStyle Hidden -PassThru
  if ((Read-WhenReady $local "$loopbackUrl/__chronicle_health") -ne 'ChronicleDesk/2') { throw 'Incorrect loopback service.' }
  $lanIsOff = $false
  try { $null = $http.GetAsync("$lanUrl/").GetAwaiter().GetResult() } catch { $lanIsOff = $true }
  if (!$lanIsOff) { throw 'The default listener accepted a LAN connection.' }
  $lan = Start-Process -FilePath $tool -ArgumentList @('--serve-lan-only', $port, $LanAddress.IPAddressToString) -WindowStyle Hidden -PassThru
  if ((Read-WhenReady $lan "$lanUrl/") -notmatch 'Local network guest') { throw 'The guest page is missing.' }
  foreach ($path in @('/src/desk.js','/scenarios/oneshots.json')) {
    if ([int]$http.GetAsync("$lanUrl$path").GetAwaiter().GetResult().StatusCode -ne 200) { throw "Missing guest asset: $path." }
  }
  foreach ($path in @('/__chronicle_health','/README.md','/api/storyteller/status')) {
    if ([int]$http.GetAsync("$lanUrl$path").GetAwaiter().GetResult().StatusCode -ne 404) { throw "Unexpected LAN route: $path." }
  }
  $badHost = [Net.Http.HttpRequestMessage]::new([Net.Http.HttpMethod]::Get, "$lanUrl/")
  $badHost.Headers.Host = "127.0.0.1:$port"
  if ([int]$http.SendAsync($badHost).GetAwaiter().GetResult().StatusCode -ne 403) { throw 'The LAN listener accepted an unexpected Host.' }
  $post = [Net.Http.HttpRequestMessage]::new([Net.Http.HttpMethod]::Post, "$lanUrl/")
  if ([int]$http.SendAsync($post).GetAwaiter().GetResult().StatusCode -ne 405) { throw 'The LAN listener accepted a write.' }
  Stop-Process -Id $lan.Id
  $lan.WaitForExit()
  if ((Read-WhenReady $local "$loopbackUrl/__chronicle_health") -ne 'ChronicleDesk/2') { throw 'Stopping the LAN listener interrupted loopback.' }
  Write-Host 'PASS: LAN opt-in, private IPv4 page and assets, restricted routes, and independent loopback.'
} finally {
  $http.Dispose()
  foreach ($process in @($lan, $local)) {
    if ($null -eq $process) { continue }
    if (!$process.HasExited) { Stop-Process -Id $process.Id; $process.WaitForExit() }
    $process.Dispose()
  }
}
