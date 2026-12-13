# Speaks each { text, rate, out } of a JSON job file into a WAV with the Japanese voice installed on Windows:
# the same local voice the game uses in the browser. usage: powershell -File tts.ps1 job.json
param([string]$job)
Add-Type -AssemblyName System.Speech
$items = Get-Content -Raw -Encoding UTF8 $job | ConvertFrom-Json
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$ja = $s.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like 'ja*' } | Select-Object -First 1
if (-not $ja) { Write-Error 'no Japanese voice installed'; exit 2 }
$s.SelectVoice($ja.VoiceInfo.Name)
foreach ($it in $items) { $s.Rate = [int]$it.rate; $s.SetOutputToWaveFile($it.out); $s.Speak([string]$it.text) }
$s.SetOutputToNull(); $s.Dispose()
Write-Output $ja.VoiceInfo.Name
