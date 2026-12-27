#Requires -Version 5.1
<#
.SYNOPSIS
    Transmet à SeaPilot le premier point GPS valide, puis au plus un point toutes les 10 minutes.
.DESCRIPTION
    Sur le PC du navire, configurer une sortie dédiée NMEA 0183 RMC en UDP
    vers 127.0.0.1, port 10111. Ne pas utiliser en simulation ou en relecture.
    Lancer .\SeaPilot-GPS.ps1 puis saisir la clé du navire. Ctrl+C pour arrêter.
    -EnregistrerCle mémorise ou remplace la clé pour cet utilisateur Windows.
    -OublierCle supprime la copie locale. Révoquer la clé dans SeaPilot si besoin.
#>
[CmdletBinding(DefaultParameterSetName='Read')]
param(
    [Parameter(ParameterSetName='Save')][switch]$EnregistrerCle,
    [Parameter(ParameterSetName='Delete')][switch]$OublierCle
)

function ConvertFrom-SeaPilotRmc {
    param([string]$Sentence, [datetime]$UtcNow)
    # Only current, active GNSS fixes. Discard AIS targets and other NMEA sentences.
    if ($Sentence.Length -gt 128 -or $Sentence -cnotmatch '^\$([A-Z]{2}RMC,[^*\r\n]+)\*([a-fA-F0-9]{2})$') { return }
    $body = $Matches[1]
    $checksum = [Convert]::ToInt32($Matches[2], 16)
    foreach ($c in $body.ToCharArray()) { $checksum = $checksum -bxor [int]$c }
    if ($checksum -ne 0) { return }

    $f = $body.Split(',')
    if ($f.Length -lt 12 -or $f.Length -gt 14 -or $f[2] -cne 'A') { return }
    # Pre-2.3 RMC has no mode. Otherwise require a measured position (no dead reckoning, manual or simulator).
    if ($f.Length -gt 12 -and $f[12] -cnotmatch '^[ADFRP]$') { return }
    if ($f.Length -eq 14 -and $f[13] -cnotmatch '^[ADV]$') { return }
    if ($f[1] -notmatch '^[0-9]{6}(\.[0-9]{1,7})?$' -or $f[9] -notmatch '^[0-9]{6}$') { return }
    $culture = [Globalization.CultureInfo]::InvariantCulture
    $style = [Globalization.DateTimeStyles]'AssumeUniversal, AdjustToUniversal'
    $stamp = [datetime]::MinValue
    $time = $f[9].Substring(0,4) + '20' + $f[9].Substring(4) + $f[1]
    if (![datetime]::TryParseExact($time, 'ddMMyyyyHHmmss.FFFFFFF', $culture, $style, [ref]$stamp)) { return }
    if ($stamp -gt $UtcNow -or ($UtcNow - $stamp).TotalSeconds -gt 120) { return }

    if ($f[3] -notmatch '^[0-9]{2}[0-5][0-9](\.[0-9]+)?$' -or $f[4] -cnotmatch '^[NS]$' -or
        $f[5] -notmatch '^[0-9]{3}[0-5][0-9](\.[0-9]+)?$' -or $f[6] -cnotmatch '^[EW]$') { return }
    $lat = [int]$f[3].Substring(0,2) + [double]::Parse($f[3].Substring(2), $culture) / 60
    $lon = [int]$f[5].Substring(0,3) + [double]::Parse($f[5].Substring(3), $culture) / 60
    if ($lat -gt 90 -or $lon -gt 180 -or ($lat -eq 0 -and $lon -eq 0)) { return }
    if ($f[4] -ceq 'S') { $lat = -$lat }
    if ($f[6] -ceq 'W') { $lon = -$lon }
    return @{
        latitude = $lat
        longitude = $lon
        observed_at = $stamp.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", $culture)
    }
}

function Send-SeaPilotDatagram {
    [CmdletBinding()]
    param([string]$Packet, [datetime]$Now, [hashtable]$State, $Client)
    if ($Now -lt $State.NextAttempt -or $Packet.Length -gt 8192) { return }
    $latest = $null
    foreach ($line in ($Packet -split '[\r\n]+')) {
        $point = ConvertFrom-SeaPilotRmc $line $Now
        if ($point -and $point.observed_at -gt $State.LastSent -and (!$latest -or $point.observed_at -gt $latest.observed_at)) {
            $latest = $point
        }
    }
    if (!$latest) { return }
    $State.NextAttempt = $Now.AddMinutes(10)
    $content = [Net.Http.StringContent]::new((ConvertTo-Json -Compress $latest), [Text.Encoding]::UTF8, 'application/json')
    $response = $null
    try {
        $response = $Client.PostAsync('https://sea-pilot-ten.vercel.app/api/fleet-gps', $content).GetAwaiter().GetResult()
        if ($response.IsSuccessStatusCode) {
            $State.LastSent = $latest.observed_at
            Write-Host "Point transmis à SeaPilot ($($State.LastSent) UTC)."
            return
        }
        if ([int]$response.StatusCode -in 401,403) { throw 'Clé refusée. Vérifiez le jumelage avec le navire dans SeaPilot.' }
    } catch [Net.Http.HttpRequestException], [OperationCanceledException] {
        # No raw response, credentials, coordinates or replay queue.
    } finally {
        if ($response) { $response.Dispose() }
        $content.Dispose()
    }
    Write-Warning 'Envoi impossible. Nouvel essai sur un point valide dans 10 minutes.'
}

if ($MyInvocation.InvocationName -eq '.') { return } # Import the two functions for offline tests.
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'Utilisez le PC Windows du bord.' }
$keyPath = Join-Path $env:LOCALAPPDATA 'SeaPilot\gps.dpapi'
if ($OublierCle) {
    if (Test-Path -LiteralPath $keyPath) { Remove-Item -LiteralPath $keyPath }
    return
}
Add-Type -AssemblyName System.Net.Http
$handler = [Net.Http.HttpClientHandler]::new()
$handler.AllowAutoRedirect = $false
$http = [Net.Http.HttpClient]::new($handler)
$http.Timeout = [TimeSpan]::FromSeconds(10)
$receiver = [Net.Sockets.UdpClient]::new([Net.Sockets.AddressFamily]::InterNetwork)
try {
    $receiver.ExclusiveAddressUse = $true
    $receiver.Client.Bind([Net.IPEndPoint]::new([Net.IPAddress]::Loopback, 10111))
    if (!$EnregistrerCle -and (Test-Path -LiteralPath $keyPath)) {
        $secret = Get-Content -LiteralPath $keyPath | ConvertTo-SecureString
    } else {
        $secret = Read-Host 'Clé GPS du navire' -AsSecureString
    }
    $key = [Net.NetworkCredential]::new('', $secret).Password
    if ($key -cnotmatch '\A[0-9a-f]{64}\z') { throw 'Format de clé incorrect.' }
    if ($EnregistrerCle) {
        [void][IO.Directory]::CreateDirectory((Split-Path -Parent $keyPath))
        $secret | ConvertFrom-SecureString | Set-Content -LiteralPath $keyPath -Encoding Ascii
    }
    $http.DefaultRequestHeaders.Authorization = [Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer', $key)
    $key = $null
    $secret.Dispose()

    Write-Host 'SeaPilot GPS en écoute sur 127.0.0.1:10111 (UDP, RMC). Envoi toutes les 10 minutes. Ctrl+C pour arrêter.'
    $state = @{ LastSent = ''; NextAttempt = [datetime]::MinValue }
    $sender = [Net.IPEndPoint]::new([Net.IPAddress]::Loopback, 0)
    while ($true) {
        if (!$receiver.Client.Poll(500000, [Net.Sockets.SelectMode]::SelectRead)) { continue }
        $packet = $receiver.Receive([ref]$sender)
        if ($sender.Address.Equals([Net.IPAddress]::Loopback) -and $packet.Length -le 8192) {
            Send-SeaPilotDatagram ([Text.Encoding]::ASCII.GetString($packet)) ([datetime]::UtcNow) $state $http
        }
    }
} finally {
    $receiver.Dispose()
    $http.Dispose()
}
