param([Parameter(Mandatory)][string]$Root, [Parameter(Mandatory)][string]$Outside)
$ErrorActionPreference = 'Stop'
# Called from Test-SeaPilotDrive.ps1, with random fixtures under TEMP only.
$temp = [IO.Path]::GetFullPath($env:TEMP).TrimEnd('\') + '\'
if (![IO.Path]::GetFullPath($Root).StartsWith($temp + 'seapilot-drive-test-', [StringComparison]::OrdinalIgnoreCase) -or
    ![IO.Path]::GetFullPath($Outside).StartsWith($temp + 'seapilot-drive-outside-', [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Only use the temporary launcher test folders.'
}
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.IO;
public sealed class TechnicalScopeFixture {
    public Dictionary<string, object> Scope;
    public string Body;
    public string RootId = "drive_root_fixture_123";
    public string FileId = "drive_file_fixture_123";
    public int Reads, Pending;
    public bool Corrupt;
    public Func<string, string, object> Remote { get { return (resource, body) => {
        if (resource != "rpc/technical_document_drive_scope") throw new Exception("Unexpected authority.");
        Body = body;
        return Scope;
    }; } }
    public Func<string, string> DriveId { get { return path => {
        if (Directory.Exists(path)) return RootId;
        Reads++;
        if (Reads <= Pending) return "local_placeholder_123";
        if (Corrupt) File.WriteAllBytes(path, new byte[new FileInfo(path).Length]);
        return FileId;
    }; } }
}
'@
$fixture = New-Object TechnicalScopeFixture
$scope = [Collections.Generic.Dictionary[string, object]]::new()
$scope['directory'] = 'Plan et documentation technique'
$scope['folder'] = 'GOURY/Manuels'
$scope['root_id'] = $fixture.RootId
$fixture.Scope = $scope
$module = Join-Path $Root $scope['directory']
if (Test-Path -LiteralPath $module) { throw 'Installation must not create an unverified technical root.' }
New-Item -ItemType Directory -Path $module | Out-Null
$request = [Collections.Generic.Dictionary[string, object]]::new()
$request['action'] = 'write'
$request['module'] = 'technicalDocuments'
$request['vesselId'] = 7
$request['category'] = 'Manuels'
$request['fileName'] = 'Moteur 2.PDF'
$bytes = [Text.Encoding]::ASCII.GetBytes("%PDF-1.6 test")
$request['base64'] = [Convert]::ToBase64String($bytes)
function Invoke-TechnicalFixture([int]$Delay = 0) {
    [SeaPilotDriveBridge]::ExecuteTechnical($Root, $request, $fixture.Remote, $fixture.DriveId, $Delay)
}
function Assert-TechnicalRefused {
    try { Invoke-TechnicalFixture | Out-Null } catch { return }
    throw 'An invalid technical write was accepted.'
}
$fixture.Scope = $null
Assert-TechnicalRefused
$fixture.Scope = $scope
$fixture.RootId = 'wrong_root_fixture_123'
Assert-TechnicalRefused
$fixture.RootId = $scope['root_id']
foreach ($change in @(
    @{action='read'}, @{module='projects'}, @{path='GOURY/Manuels/x.pdf'}, @{vesselId=0}, @{category=''},
    @{fileName='../x.pdf'}, @{fileName='sub/x.pdf'}, @{fileName='evil.exe'}, @{fileName='a.pdf:bad.pdf'},
    @{fileName='NUL.pdf'}, @{fileName='.pdf'}, @{base64=''}, @{base64='not-base64'}
)) {
    $field = @($change.Keys)[0]
    $value = $request[$field]
    $request[$field] = $change[$field]
    Assert-TechnicalRefused
    if ($field -eq 'path') { $request.Remove($field) | Out-Null } else { $request[$field] = $value }
}
foreach ($folder in @('../Manuels', 'GOURY', 'GOURY/Manuels/Extra', 'GOURY/CON', 'GOURY/..', 'GOURY/Folder.', 'GOURY/Autre')) {
    $scope['folder'] = $folder
    Assert-TechnicalRefused
}
if ((Get-ChildItem -LiteralPath $module -Force).Count) { throw 'Rejected request changed a directory.' }
New-Item -ItemType Junction -Path (Join-Path $module 'linked') -Value $Outside | Out-Null
$scope['folder'] = 'linked/Manuels'
Assert-TechnicalRefused
if (Test-Path -LiteralPath (Join-Path $Outside 'Manuels')) { throw 'Technical folder escaped its verified root.' }
$scope['folder'] = 'GOURY/Manuels'
$fixture.Pending = 1
$receipt = Invoke-TechnicalFixture 1000
$body = $fixture.Body | ConvertFrom-Json
if ($body.p_vessel_id -ne 7 -or $body.p_category -cne 'Manuels' -or $body.base64) { throw 'Unexpected technical scope request.' }
if ($receipt.drive_file_id -cne $fixture.FileId -or $fixture.Reads -ne 2 -or $receipt.bytes -ne $bytes.Length -or
    $receipt.sha256 -cne [SeaPilotProcedureFiles]::Hash($bytes) -or $receipt.path -cnotmatch '^GOURY/Manuels/Moteur 2 - [a-f0-9]{12}\.pdf$') {
    throw 'Invalid Google Drive receipt or temporary ID.'
}
$saved = Join-Path $module $receipt.path
if ([Convert]::ToBase64String([IO.File]::ReadAllBytes($saved)) -cne $request['base64']) { throw 'Unexpected stored content.' }
$again = Invoke-TechnicalFixture
if ($again.path -eq $receipt.path -or !(Test-Path -LiteralPath $saved)) { throw 'Repeated file name overwrote a document.' }
# Exercise the native ADS reader on a temporary NTFS file, with no Google account.
Set-Content -LiteralPath $saved -Stream 'user.drive.id' -Value $fixture.FileId -NoNewline -Encoding Ascii
if ([SeaPilotDrive]::SyncedDriveId($saved) -cne $fixture.FileId) { throw 'Native Drive ID read failed.' }
foreach ($id in @('local_pending0001','abc','evil/link_1234',$fixture.RootId)) {
    $fixture.FileId = $id
    Assert-TechnicalRefused
}
$fixture.FileId = 'drive_file_fixture_456'
$fixture.Corrupt = $true
Assert-TechnicalRefused
$fixture.Corrupt = $false
foreach ($ext in @('png', 'jpg', 'jpeg', 'webp')) {
    $request['fileName'] = 'Photo.' + $ext
    $image = Invoke-TechnicalFixture
    if (!$image.path.EndsWith('.' + $ext)) { throw 'Unsupported image receipt.' }
}
$request['fileName'] = 'Plan.pdf'
$request['base64'] = [Convert]::ToBase64String([byte[]]::new(25MB + 1))
Assert-TechnicalRefused
$request['base64'] = [Convert]::ToBase64String($bytes)
$legacy = [Text.Encoding]::UTF8.GetBytes(($request | ConvertTo-Json -Compress))
$inputStream = [IO.MemoryStream]::new($legacy)
try {
    $raw = $null
    $parsed = [SeaPilotDriveBridge]::ReadRequest($inputStream, 'application/json; charset=utf-8', $legacy.Length, [ref]$raw)
    if ($null -ne $raw -or $parsed['base64'] -cne $request['base64']) { throw 'Legacy JSON transport changed.' }
    $copy = [SeaPilotDriveBridge]::ExecuteTechnical($Root, $parsed, $fixture.Remote, $fixture.DriveId, 0, $raw)
    if ($copy.sha256 -cne $receipt.sha256) { throw 'Legacy JSON did not preserve file bytes.' }
} finally { $inputStream.Dispose() }
Write-Output 'PASS: technical scope, verified shared root, safe paths, unique names, native ID, delayed sync, hash and legacy JSON limit.'

$encoding = [Text.Encoding]::UTF8
$type = 'application/octet-stream'
$planName = 'Plan ' + [char]0x00E9 + 'lectrique'
$header = '{"action":"write","module":"technicalDocuments","vesselId":7,"category":"Manuels","fileName":"' + $planName + '.pdf"}'
function Assert-BinaryRefused([byte[]]$Body, [int]$Extra = 0, [string]$ContentType = $type) {
    $stream = [IO.MemoryStream]::new($Body)
    $raw = $null
    try {
        [SeaPilotDriveBridge]::ReadRequest($stream, $ContentType, ($Body.Length + $Extra), [ref]$raw) | Out-Null
    } catch [ArgumentException] { return }
      catch [IO.IOException] { return }
    finally { $stream.Dispose() }
    throw 'Invalid binary frame accepted.'
}
foreach ($invalid in @(
    $header.Replace('technicalDocuments','projects'), $header.Replace('write','read'),
    $header.Replace('"vesselId":7','"vesselId":"7"'), $header.Replace('"vesselId":7','"vesselId":7,"path":"x.pdf"'),
    $header.Replace('"vesselId":7','"vesselId":7,"base64":"WA=="'), $header.Replace('"category"','"path"'),
    ($header + "`r"), ($header + (' ' * (8193 - $encoding.GetByteCount($header))))
)) {
    Assert-BinaryRefused ($encoding.GetBytes($invalid + "`nX"))
}
Assert-BinaryRefused ($encoding.GetBytes($header))
Assert-BinaryRefused ($encoding.GetBytes($header + "`n"))
Assert-BinaryRefused ($encoding.GetBytes($header + "`nX")) 1
Assert-BinaryRefused ($encoding.GetBytes($header + "`nX")) 0 'application/octet-stream-extra'
$badUtf8 = $encoding.GetBytes($header + "`nX")
$badUtf8[1] = 255
Assert-BinaryRefused $badUtf8

# Supply a real frame at the maximum UTF-8 header size and the full 80 MiB.
# Include LF, NUL and non-UTF-8 data to detect text conversion or over-reading.
$stream = [IO.MemoryStream]::new(8192 + 1 + 80MB + 1)
try {
    $prefix = $encoding.GetBytes($header + (' ' * (8192 - $encoding.GetByteCount($header))) + "`n")
    $stream.Write($prefix, 0, $prefix.Length)
    $stream.WriteByte(10)
    $stream.WriteByte(0)
    $stream.WriteByte(255)
    $stream.SetLength($prefix.Length + 80MB)
    $stream.Position = $stream.Length - 1
    $stream.WriteByte(127)
    $stream.Position = $prefix.Length
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $expectedHash = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '').ToLowerInvariant() }
    finally { $sha.Dispose() }
    $stream.Position = 0
    $raw = $null
    $parsed = [SeaPilotDriveBridge]::ReadRequest($stream, $type, $stream.Length, [ref]$raw)
    if ($parsed['fileName'] -cne ($planName + '.pdf') -or $raw.Length -ne 80MB -or $stream.Position -ne $stream.Length) {
        throw 'Binary transport damaged UTF-8 metadata, file length or stream boundary.'
    }
    $copy = [SeaPilotDriveBridge]::ExecuteTechnical($Root, $parsed, $fixture.Remote, $fixture.DriveId, 0, $raw)
    if ($copy.bytes -ne 80MB -or $copy.sha256 -cne $expectedHash -or $copy.drive_file_id -cne $fixture.FileId -or
        $copy.path -cnotmatch '^GOURY/Manuels/[^/\\]+ - [a-f0-9]{12}\.pdf$' -or
        !(Test-Path -LiteralPath (Join-Path $module $copy.path))) { throw '80 MiB transfer failed verification.' }
    Remove-Item -LiteralPath (Join-Path $module $copy.path)
    # Shorten the header by one byte so the same overall frame has 80 MiB + 1.
    # This must fail on actual file length, even within the total HTTP limit.
    $stream.Position = $prefix.Length - 2
    $stream.WriteByte(10)
    $stream.Position = 0
    $raw = $null
    $rejected = $false
    try { [SeaPilotDriveBridge]::ReadRequest($stream, $type, $stream.Length, [ref]$raw) | Out-Null }
    catch [ArgumentException] { $rejected = $_.Exception.Message -match '80 Mo' }
    if (!$rejected -or $stream.Position -ge $prefix.Length) { throw '80 MiB plus one was not rejected before reading the file.' }
} finally { $stream.Dispose() }
Write-Output 'PASS: strict UTF-8 binary frame, 8192-byte header, exact 80 MiB file and SHA-256, 80 MiB plus one refused.'
