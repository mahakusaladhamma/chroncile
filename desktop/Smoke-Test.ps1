param([Parameter(Mandatory=$true)][string]$Executable)
$ErrorActionPreference = 'Stop'
$tool = (Resolve-Path -LiteralPath $Executable).Path
$socket = [System.Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
$socket.Start()
$port = ([Net.IPEndPoint]$socket.LocalEndpoint).Port
$socket.Stop()
$base = "http://127.0.0.1:$port"
$process = Start-Process -FilePath $tool -ArgumentList @('--serve-only', $port) -WindowStyle Hidden -PassThru
$http = [Net.Http.HttpClient]::new()
$http.Timeout = [TimeSpan]::FromSeconds(2)
try {
  $identity = $null
  for ($i=0; $i -lt 80; $i++) {
    if ($process.HasExited) { throw "ChronicleDesk exited with $($process.ExitCode)." }
    try { $identity = $http.GetStringAsync("$base/__chronicle_health").GetAwaiter().GetResult(); break } catch {}
    Start-Sleep -Milliseconds 250
  }
  if ($identity -ne 'ChronicleDesk/2') { throw 'The packaged app did not start its HTTP server.' }
  $html = $http.GetStringAsync("$base/").GetAwaiter().GetResult()
  if ($html -notmatch 'Quick V20 playtest' -or $html -notmatch 'storyteller-provider.js') { throw 'Incorrect embedded entry page.' }
  foreach ($route in @('desk.css','desk.js','narration-audit.js','archive-scene.js','scene-log.js','scene-layout.js','scene-assets.js','scene-editor.js','scene-sync.js','chronicle-turns.js','chronicle-canon.js','chronicle-storage.js','chronicle-lore.js','chronicle-cast.js','cast-ui.js','chronicle-changes.js','chronicle-backup.js','chronicle-wheel.js','chronicle-netlog.js','chronicle-vault.js','storyteller-provider.js','storyteller-agent.js','llm-lab.js','v20-dice.js','v20-sheets.js','v20-reference.js','systems.js','v20-system.js','v20-mechanics.js','freeform-system.js','addon-phone.js','v20-creation.js','dnd5e-rules.js','chronicle-combat.js','dnd5e-system.js','dnd5e-ui.js')) {
    if (!$http.GetStringAsync("$base/src/$route").GetAwaiter().GetResult().Trim()) { throw "Missing embedded $route." }
  }
  $oneshots = $http.GetAsync("$base/scenarios/oneshots.json").GetAwaiter().GetResult()
  if (!$oneshots.IsSuccessStatusCode -or $oneshots.Content.Headers.ContentType.MediaType -ne 'application/json') {
    throw 'Missing embedded Oneshot catalog.'
  }
  $catalog = $oneshots.Content.ReadAsStringAsync().GetAwaiter().GetResult() | ConvertFrom-Json
  if ($catalog.scenarios.Count -lt 2) { throw 'Incorrect embedded Oneshot catalog.' }
  if ([int]$http.GetAsync("$base/README.md").GetAwaiter().GetResult().StatusCode -ne 404) { throw 'Unexpected public file.' }
  $badHost = [Net.Http.HttpRequestMessage]::new([Net.Http.HttpMethod]::Get, "$base/")
  $badHost.Headers.Host = "other.invalid:$port"
  if ([int]$http.SendAsync($badHost).GetAwaiter().GetResult().StatusCode -ne 403) { throw 'Unapproved Host accepted.' }
  $post = [Net.Http.HttpRequestMessage]::new([Net.Http.HttpMethod]::Post, "$base/")
  if ([int]$http.SendAsync($post).GetAwaiter().GetResult().StatusCode -ne 405) { throw 'Write request accepted.' }
  $blockedBridge = $http.GetAsync("$base/api/storyteller/status").GetAwaiter().GetResult()
  if ([int]$blockedBridge.StatusCode -ne 403) { throw 'Bridge accepted a client without same-origin metadata.' }
  $bridge = Start-Process -FilePath $tool -ArgumentList @('--bridge-self-test') -WindowStyle Hidden -Wait -PassThru
  if ($bridge.ExitCode -ne 0) { throw 'Mock provider bridge self-test failed.' }
  Write-Host 'PASS: portable executable, loopback server, embedded application, route restrictions, and mock provider bridge.'
} finally {
  $http.Dispose()
  if (!$process.HasExited) { Stop-Process -Id $process.Id; $process.WaitForExit() }
  $process.Dispose()
}
