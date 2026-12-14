# Reading (kana) of each Japanese string in a JSON array, with the analyzer that ships with Windows.
# Used by build-voice.mjs to compare what a recording says with what it should say.
# usage: powershell -File yomi.ps1 in.json out.json
param([string]$in, [string]$out)
$null = [Windows.Globalization.JapanesePhoneticAnalyzer, Windows.Globalization, ContentType = WindowsRuntime]
$items = Get-Content -Raw -Encoding UTF8 $in | ConvertFrom-Json
$res = New-Object System.Collections.Generic.List[string]
foreach ($t in $items) {
  $s = [string]$t
  if ([string]::IsNullOrWhiteSpace($s)) { $res.Add(''); continue }
  try {
    # the analyzer takes at most 100 characters per call
    $y = ''
    for ($i = 0; $i -lt $s.Length; $i += 90) {
      $part = $s.Substring($i, [Math]::Min(90, $s.Length - $i))
      $y += (([Windows.Globalization.JapanesePhoneticAnalyzer]::GetWords($part) | ForEach-Object { $_.YomiText }) -join '')
    }
    $res.Add($y)
  } catch { $res.Add('') }
}
[System.IO.File]::WriteAllText($out, (ConvertTo-Json -InputObject $res.ToArray() -Compress), (New-Object System.Text.UTF8Encoding($false)))
