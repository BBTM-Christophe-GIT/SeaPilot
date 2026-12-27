#Requires -Version 5.1
# Offline tests. The script is dot-sourced only, with no socket, disk key or real HTTP client.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
Add-Type -AssemblyName System.Net.Http
. (Join-Path $PSScriptRoot '..\..\public\connectors\SeaPilot-GPS.ps1')

function New-TestSentence([string]$Body) {
    $value = 0
    foreach ($c in $Body.ToCharArray()) { $value = $value -bxor [int]$c }
    return '$' + $Body + '*' + $value.ToString('X2')
}

$utc = ([datetime]'2026-12-26T14:00:00Z').ToUniversalTime()
$rmc = 'GNRMC,135959.12,A,4929.400,N,00106.000,W,0.0,0.0,261226,,,D'
$full = New-TestSentence $rmc
$fix = ConvertFrom-SeaPilotRmc $full $utc
if ($fix.observed_at -ne '2026-12-26T13:59:59.120Z' -or
    [math]::Abs($fix.latitude - 49.49) -gt 0.000001 -or $fix.longitude -ne -1.1) { throw 'Incorrect GNSS fix' }
$legacy = New-TestSentence 'GPRMC,135800,A,1234.500,S,00230.000,E,,,261226,,'
$fix = ConvertFrom-SeaPilotRmc $legacy $utc
if ($fix.latitude -ne -12.575 -or $fix.longitude -ne 2.5) { throw 'South/east coordinates or 120s boundary' }
if (ConvertFrom-SeaPilotRmc $legacy $utc.AddSeconds(1)) { throw 'Stale fix' }
if (ConvertFrom-SeaPilotRmc $full $utc.AddSeconds(-1)) { throw 'Future fix' }
if (ConvertFrom-SeaPilotRmc ($full.Replace('4929','4928')) $utc) { throw 'Bad checksum' }
if (ConvertFrom-SeaPilotRmc ('$' + $rmc) $utc) { throw 'Missing checksum' }
if (!(ConvertFrom-SeaPilotRmc (New-TestSentence ($rmc + ',V')) $utc)) { throw 'NMEA 4.1' }
foreach ($change in @(
    @('261226','311126'), @('261226','261225'), @('135959','246099'), @(',A,',',V,'),
    @('GNRMC','GNGGA'), @(',D',',M'), @(',D',',S'), @(',D',',N'), @(',D',',E'), @(',D',',A,N'),
    @('4929','4960'), @('4929','9029'), @('00106','18006'), @('00106','0106'), @(',W,',',N,'),
    @('4929.400,N,00106.000','0000.000,N,00000.000')
)) {
    if (ConvertFrom-SeaPilotRmc (New-TestSentence $rmc.Replace($change[0], $change[1])) $utc) {
        throw "Invalid fix accepted for $change"
    }
}

$fake = [pscustomobject]@{ Count = 0; Code = 204; Url = ''; Json = '' }
$fake | Add-Member -MemberType ScriptMethod -Name PostAsync -Value {
    param($url, $content)
    $this.Count++
    $this.Url = $url
    $this.Json = $content.ReadAsStringAsync().GetAwaiter().GetResult()
    $task = [Threading.Tasks.TaskCompletionSource[Net.Http.HttpResponseMessage]]::new()
    if (!$this.Code) {
        $task.SetException([Net.Http.HttpRequestException]::new('Synthetic network failure'))
    } else {
        $task.SetResult([Net.Http.HttpResponseMessage]::new([Net.HttpStatusCode]$this.Code))
    }
    return $task.Task
}
$state = @{ LastSent = ''; NextAttempt = [datetime]::MinValue }
Send-SeaPilotDatagram ('!AIVDM' + [Environment]::NewLine + $full + [Environment]::NewLine + $legacy) $utc $state $fake
$json = $fake.Json | ConvertFrom-Json
if ($fake.Count -ne 1 -or $fake.Url -cne 'https://sea-pilot-ten.vercel.app/api/fleet-gps' -or
    $fake.Json -notmatch '"observed_at":"2026-12-26T13:59:59.120Z"' -or
    [math]::Abs($json.latitude - 49.49) -gt 0.000001 -or $json.longitude -ne -1.1 -or
    @($json.PSObject.Properties.Name).Count -ne 3) { throw 'Unexpected request' }
# A duplicate is rejected even when the transmission window is open.
$replay = @{ LastSent = $state.LastSent; NextAttempt = [datetime]::MinValue }
Send-SeaPilotDatagram $full $utc.AddSeconds(1) $replay $fake
if ($fake.Count -ne 1) { throw 'Replayed fix' }

$next = New-TestSentence $rmc.Replace('135959','140959')
Send-SeaPilotDatagram $next $utc.AddMilliseconds(599999) $state $fake
Send-SeaPilotDatagram $full $utc.AddSeconds(600) $state $fake
if ($fake.Count -ne 1) { throw 'Early transmission or stale fix' }
Send-SeaPilotDatagram $next $utc.AddSeconds(600) $state $fake
if ($fake.Count -ne 2 -or $state.LastSent -ne '2026-12-26T14:09:59.120Z') { throw 'Ten-minute boundary' }

$fake.Code = 0
Send-SeaPilotDatagram (New-TestSentence $rmc.Replace('135959','141959')) $utc.AddMinutes(20) $state $fake -WarningAction SilentlyContinue
$recovered = New-TestSentence $rmc.Replace('135959','142959')
Send-SeaPilotDatagram $recovered $utc.AddSeconds(1799.5) $state $fake
if ($fake.Count -ne 3 -or $state.LastSent -ne '2026-12-26T14:09:59.120Z') { throw 'Retry timing' }
$fake.Code = 204
Send-SeaPilotDatagram $recovered $utc.AddMinutes(30) $state $fake
if ($fake.Count -ne 4 -or $state.LastSent -ne '2026-12-26T14:29:59.120Z') { throw 'Recovery' }
$fake.Code = 401
try {
    Send-SeaPilotDatagram (New-TestSentence $rmc.Replace('135959','143959')) $utc.AddMinutes(40) $state $fake
    throw 'Relay must stop when the token is rejected'
} catch {
    if ($_.Exception.Message -notlike 'Clé refusée*') { throw }
}
Write-Output 'SeaPilot GPS : tests hors ligne réussis.'
