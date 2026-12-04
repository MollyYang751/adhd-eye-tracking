# Downloads OneStopQA (CC BY-SA 4.0) and builds ..\passages.js.
# Each passage = the first 3 paragraphs of an article, at one reading level
# (-Level Ele, Int or Adv; default Ele = Elementary, the easiest), with one
# question per paragraph. In the source, answer "a" is always correct; the website
# shuffles the options when it shows them.
param(
  [Parameter(Mandatory = $true)][string]$RawDir,
  [string[]]$Exclude = @(),
  [ValidateSet('Ele', 'Int', 'Adv')][string]$Level = 'Ele'
)

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$headers = @{ 'User-Agent' = 'research-data-fetch' }
New-Item -ItemType Directory -Force $RawDir | Out-Null

$tree = Invoke-RestMethod -Uri 'https://api.github.com/repos/berzak/onestop-qa/git/trees/master?recursive=1' -Headers $headers
$files = $tree.tree | Where-Object { $_.path -like 'annotations/annotated_articles/*.txt' }
foreach ($file in $files) {
  $target = Join-Path $RawDir (Split-Path $file.path -Leaf)
  if (-not (Test-Path $target)) {
    Invoke-WebRequest -Uri "https://raw.githubusercontent.com/berzak/onestop-qa/master/$($file.path)" -OutFile $target -UseBasicParsing -Headers $headers
  }
}

function Remove-Tags([string]$text) { ($text -replace '</?[AD]\d?>', '').Trim() }
function Remove-Label([string]$text) { ($text -replace '^[a-d]:\s*', '').Trim() }

$passages = @()
foreach ($path in Get-ChildItem $RawDir -Filter *.txt | Sort-Object Name) {
  $lines = [IO.File]::ReadAllLines($path.FullName, [Text.Encoding]::UTF8) | ForEach-Object { $_.Trim() } | Where-Object { $_ }
  $paragraphs = @()
  $current = $null
  for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -eq '# Paragraph') {
      if ($current) { $paragraphs += $current }
      $levelLine = $lines[($i + 1)..($i + 3)] | Where-Object { $_ -like "$($Level):*" } | Select-Object -First 1
      $current = [pscustomobject]@{ text = (Remove-Tags ($levelLine -replace "^$($Level):\s*", '')); questions = @() }
    }
    elseif ($current -and $lines[$i] -match '^Q\d?:\s*(.+)$') {
      $current.questions += [pscustomobject]@{
        prompt  = $Matches[1].Trim()
        correct = Remove-Label $lines[$i + 1]
        wrong   = @((Remove-Label $lines[$i + 2]), (Remove-Label $lines[$i + 3]), (Remove-Label $lines[$i + 4]))
      }
    }
  }
  if ($current) { $paragraphs += $current }

  $used = $paragraphs | Select-Object -First 3
  $text = @($used | ForEach-Object { $_.text })
  $passages += [pscustomobject]@{
    id         = $path.BaseName
    title      = $lines[1]
    wordCount  = (($text -join ' ') -split '\s+').Count
    paragraphs = $text
    questions  = @($used | ForEach-Object { $_.questions[0] })
  }
}

$selected = @($passages | Where-Object { $Exclude -notcontains $_.id })
$json = ConvertTo-Json -InputObject $selected -Depth 6
$out = Join-Path (Split-Path $PSScriptRoot -Parent) 'passages.js'
[IO.File]::WriteAllText($out, "window.PASSAGES = $json;`n", (New-Object Text.UTF8Encoding($false)))

"Parsed $($passages.Count) articles; wrote $($selected.Count) passages to $out"
$passages | ForEach-Object {
  [pscustomobject]@{
    Words = $_.wordCount
    Qs    = @($_.questions).Count
    Paras = @($_.paragraphs).Count
    Kept  = ($Exclude -notcontains $_.id)
    Id    = $_.id
  }
} | Format-Table -AutoSize | Out-String -Width 140
