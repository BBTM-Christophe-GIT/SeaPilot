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
Write-Output 'PASS: technical scope, verified shared root, safe vessel/category paths, unique names, native ID, delayed sync, hash and 25 MiB limit.'
