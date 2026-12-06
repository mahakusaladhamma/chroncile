param([Parameter(Mandatory=$true)][string]$Executable,[switch]$Structured)
$ErrorActionPreference='Stop'
# Windows PowerShell 5.1 does not load HttpClient by default; PowerShell 7 ignores this.
Add-Type -AssemblyName System.Net.Http
$tool=(Resolve-Path -LiteralPath $Executable).Path
$sock=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0)
$sock.Start()
$port=([Net.IPEndPoint]$sock.LocalEndpoint).Port
$sock.Stop()
$app=Start-Process -FilePath $tool -ArgumentList @('--serve-only',$port) -WindowStyle Hidden -PassThru
$http=[Net.Http.HttpClient]::new()
$http.Timeout=[TimeSpan]::FromSeconds(15)
$base="http://127.0.0.1:$port"
function Query($Source,$Body,$Origin=$base,$Site='same-origin') {
  $req=[Net.Http.HttpRequestMessage]::new([Net.Http.HttpMethod]::Post,"$base/api/storyteller/research/$Source")
  $req.Headers.Add('Origin',$Origin)
  $req.Headers.Add('Sec-Fetch-Site',$Site)
  $req.Headers.Add('X-ChronicleDesk-Bridge','1')
  $req.Content=[Net.Http.StringContent]::new($Body,[Text.Encoding]::UTF8,'application/json')
  $res=$http.SendAsync($req).GetAwaiter().GetResult()
  return @{status=[int]$res.StatusCode; body=$res.Content.ReadAsStringAsync().GetAwaiter().GetResult()}
}
try {
  $ok=$false
  for($i=0;$i -lt 50;$i++) {
    try { if($http.GetStringAsync("$base/__chronicle_health").GetAwaiter().GetResult() -eq 'ChronicleDesk/2'){$ok=$true;break} } catch{}
    Start-Sleep -Milliseconds 250
  }
  if(!$ok){throw 'Desktop server did not start'}
  $plain='{"query":"blood points per turn generation"}'
  if((Query 'rules' $plain 'https://other.invalid' 'cross-site').status -ne 403){throw 'Cross-origin access'}
  if((Query 'rules' '{"query":"blood","path":"secret.txt"}').status -ne 400){throw 'Extra request fields accepted'}
  $r=Query 'rules' $plain
  $hits=($r.body | ConvertFrom-Json).results
  if($r.status -ne 200 -or !$hits.Count -or !($hits[0].title -match 'PDF page') -or $hits[0].url){throw 'Expected local PDF passages'}
  Write-Host ('PASS: real local rule search returned ' + $hits.Count + ' cited passages (no text exported).')
  if ($Structured) {
    $cases=@(
      @{ Q='Forgetful Mind'; Title='The Forgetful Mind.*book p\. 154'; Snippet='Wits \+ Subterfuge|reconstruct entire periods' },
      @{ Q='Beherrschung Gedächtnis verändern'; Title='The Forgetful Mind'; Snippet='Wits \+ Subterfuge|reconstruct entire periods' },
      @{ Q='V20 eighth generation blood points per turn'; Title='Generation table.*book p\. 270'; Snippet='Eighth: 5 / 15 / 3' },
      @{ Q='Obfuscate Unseen Presence'; Title='Unseen Presence.*book p\. 185'; Snippet='Wits \+ Stealth' },
      @{ Q='Presence Awe'; Title='Presence.*book p\. 194'; Snippet='Charisma \+ Performance' },
      # General mechanics outrank Discipline powers that merely mention them.
      @{ Q='frenzy difficulty'; Title='(Roleplaying Frenzy|Nature of the Beast).*book p\. 29[89]'; Snippet='[Ff]renzy' },
      @{ Q='botch'; Title='Botches.*book p\. 250'; Snippet='botch' },
      @{ Q='wound penalties'; Title='Health.*book p\. (121|282)'; Snippet='[Ww]ound' }
    )
    foreach($check in $cases){
      $result=Query 'rules' (@{query=$check.Q}|ConvertTo-Json -Compress)
      if($result.status -ne 200){throw "Structured lookup failed: $($check.Q)"}
      $items=($result.body|ConvertFrom-Json).results
      if(!($items | Where-Object { $_.title -match $check.Title -and $_.snippet -match $check.Snippet })){
        throw "Expected evidence missing for $($check.Q): $($items.title -join ', ')"
      }
    }
    Write-Host 'PASS: original structured book pages, EN/DE aliases, generation table, and named power rules.'
  }
  $env:CHRONICLE_DESK_PORT="$port"
  $check=@(
    '{"jsonrpc":"2.0","id":1,"method":"tools/list"}',
    '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"local_rules","arguments":{"query":"generation blood points per turn"}}}'
  ) | node research/mcp.mjs | ForEach-Object {$_ | ConvertFrom-Json}
  if($check.Count -ne 2 -or $check[0].result.tools.Count -ne 2 -or $check[1].result.isError -or $check[1].result.content[0].text -notmatch 'PDF page'){throw 'MCP smoke failed'}
  Write-Host 'PASS: OpenCode-compatible MCP tools/list and local_rules call.'
  if ($env:CHRONICLE_TEST_MOCK_SEARCH -eq '1') {
    $r=Query 'web' '{"query":"Glasgow public archive"}'
    if($r.status -ne 200 -or (($r.body | ConvertFrom-Json).results.Count -ne 1) -or $r.body -notmatch 'Public archive'){throw 'Mock SearXNG bridge failed'}
    Write-Host 'PASS: fixed loopback search request, normalized result, unsafe URL omitted.'
  }
} finally {
  $http.Dispose()
  if(!$app.HasExited){Stop-Process -Id $app.Id; $app.WaitForExit()}
  $app.Dispose()
}
