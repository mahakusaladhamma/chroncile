param([Parameter(Mandatory=$true)][string]$SourceDirectory)
$ErrorActionPreference='Stop'
$source=Join-Path (Resolve-Path -LiteralPath $SourceDirectory).ProviderPath 'suche\chunks.jsonl'
$file=Get-Item -LiteralPath $source
if ($file.Length -lt 4096 -or $file.Length -gt 4000000 -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Expected a regular VTM20_LLM suche/chunks.jsonl source.'
}
$ids=[Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
$enc=[Text.UTF8Encoding]::new($false,$true)
$chapters=@{}
$prepared=[Collections.Generic.List[string]]::new()
$corrected=0
$sourceRoot=(Resolve-Path -LiteralPath $SourceDirectory).ProviderPath
$pageMark='<!--\s*Seite\s+(-?\d+)\s*\(PDF\s+\d+\)\s*-->|\[S\.\s*(-?\d+)\]'
foreach($line in [IO.File]::ReadLines($source,$enc)){
    if (!$line) { continue }
    $entry=ConvertFrom-Json -InputObject $line
    if ($entry.id -isnot [string] -or !$ids.Add($entry.id) -or $entry.datei -notmatch '^kapitel/' -or
        $entry.abschnitt -isnot [string] -or $entry.text -isnot [string] -or !$entry.text -or
        $entry.seite_buch -isnot [ValueType] -or $entry.seite_buch -lt -7 -or $entry.seite_buch -gt 520) {
        throw 'Invalid or duplicate V20 source entry. The existing active copy was not changed.'
    }
    # Many chunks inherit the section's opening page. Recover exact page provenance
    # only when the leading paragraph matches a unique position in its source file.
    $lead=($entry.text.Trim() -split '\r?\n' | Select-Object -First 1)
    if ($lead.Length -ge 48 -and !$lead.StartsWith('[S.') -and $entry.datei -match '^kapitel/[a-zA-Z0-9_-]+/[a-zA-Z0-9_-]+\.md$') {
        if (!$chapters.ContainsKey($entry.datei)) {
            $chapter=Join-Path $sourceRoot $entry.datei
            $parent=Split-Path -Parent $chapter
            $safe=$true
            foreach($part in @((Join-Path $sourceRoot 'kapitel'),$parent,$chapter)){
                $item=Get-Item -LiteralPath $part -ErrorAction SilentlyContinue
                if (!$item -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {$safe=$false;break}
            }
            $chapters[$entry.datei]=if($safe -and $item.Length -le 400000){[IO.File]::ReadAllText($chapter,$enc)}else{''}
        }
        $text=$chapters[$entry.datei]
        $anchor=$lead.Substring(0,[Math]::Min(72,$lead.Length))
        $pos=$text.IndexOf($anchor,[StringComparison]::Ordinal)
        if ($pos -ge 0 -and $text.IndexOf($anchor,$pos+1,[StringComparison]::Ordinal) -lt 0) {
            $page=[Regex]::Matches($text.Substring(0,$pos),$pageMark) | Select-Object -Last 1
            if ($page) {
                $printed=if($page.Groups[1].Success){[int]$page.Groups[1].Value}else{[int]$page.Groups[2].Value}
                if ($printed -ne $entry.seite_buch -and $printed -ge -7 -and $printed -le 520) {
                    $entry.seite_buch=$printed
                    $corrected++
                }
            }
        }
    }
    $prepared.Add(($entry|ConvertTo-Json -Compress -Depth 5))
}
if ($ids.Count -lt 150 -or $ids.Count -gt 1500) {throw 'Expected a full V20 Core index.'}
$folder=Join-Path $env:LOCALAPPDATA 'ChronicleDesk\Rules'
[IO.Directory]::CreateDirectory($folder) | Out-Null
if ((Get-Item -LiteralPath $folder).Attributes -band [IO.FileAttributes]::ReparsePoint) {throw 'Rule directory must not be a junction.'}
$dest=Join-Path $folder 'VTM20_LLM.chunks.jsonl'
if ((Test-Path -LiteralPath $dest) -and ((Get-Item -LiteralPath $dest).Attributes -band [IO.FileAttributes]::ReparsePoint)) {throw 'Cannot replace a linked corpus.'}
$temp=Join-Path $folder ('v20-import-'+[Guid]::NewGuid().ToString('N')+'.part')
[IO.File]::WriteAllLines($temp,$prepared,$enc)
# Windows PowerShell 5.1 (.NET Framework) has no overwriting Move; Replace swaps an existing copy atomically.
if (Test-Path -LiteralPath $dest) { [IO.File]::Replace($temp,$dest,[NullString]::Value) } else { [IO.File]::Move($temp,$dest) }
Write-Output ("Installed $($ids.Count) V20 passages for local use. Corrected $corrected starting-page labels from the matching source text. Original and older TXT fallback were not modified.")
