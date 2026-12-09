[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string] $BoxPath,

    [Parameter()]
    [ValidatePattern('^[A-Za-z0-9_-]+$')]
    [string] $RemoteName = 'onedrive',

    [Parameter()]
    [ValidatePattern('^[A-Za-z0-9._-]+$')]
    [string] $RemoteFolder = 'vagrant',

    [Parameter()]
    [string] $VagrantfilePath,

    [Parameter()]
    [string] $PublicationPath,

    [Parameter()]
    [ValidatePattern('^[A-Za-z0-9_-]+$')]
    [string] $CatalogNamespace = 'silvestrini',

    [Parameter()]
    [ValidateSet('x86_64', 'aarch64', 'arm64', 'i386', 'x86')]
    [string] $Architecture,

    [Parameter()]
    [string] $CatalogPath
)

$ErrorActionPreference = 'Stop'
$resolvedBox = Resolve-Path -LiteralPath $BoxPath -ErrorAction Stop
if (-not (Test-Path -LiteralPath $resolvedBox.Path -PathType Leaf) -or $resolvedBox.Path -notmatch '\.box$') {
    throw "Informe o caminho de um arquivo .box: $BoxPath"
}

$rcloneCommand = Get-Command rclone -ErrorAction SilentlyContinue
if ($rcloneCommand) {
    $rclone = $rcloneCommand.Source
}
elseif (Test-Path -LiteralPath 'E:\Apps\rclone\rclone.exe') {
    $rclone = 'E:\Apps\rclone\rclone.exe'
}
else {
    throw 'rclone não foi encontrado. Instale-o ou adicione-o ao PATH.'
}

$remotes = @(& $rclone listremotes 2>&1)
if ($LASTEXITCODE -ne 0) {
    throw "Não foi possível listar os remotes do rclone: $($remotes -join "`n")"
}
if ($remotes -notcontains "$RemoteName`:") {
    throw "Remote '$RemoteName' não está configurado. Configure-o com 'rclone config' e autentique o OneDrive nesta máquina."
}

$boxFile = Get-Item -LiteralPath $resolvedBox.Path
$providerFolder = Split-Path -Leaf (Split-Path -Parent $boxFile.FullName)
$provider = switch ($providerFolder.ToLowerInvariant()) {
    'virtualbox' { 'virtualbox' }
    'vmware' { 'vmware_desktop' }
    'parallels' { 'parallels' }
    'utm' { 'utm' }
    'qemu' { 'qemu' }
    'hyperv' { 'hyperv' }
    default { throw "Provider de box Bento não reconhecido: $($boxFile.DirectoryName)" }
}
$version = Split-Path -Leaf (Split-Path -Parent $boxFile.DirectoryName)
$osName = Split-Path -Leaf (Split-Path -Parent (Split-Path -Parent $boxFile.DirectoryName))
foreach ($segment in @($RemoteFolder, $osName, $version, $providerFolder)) {
    if ($segment -notmatch '^[A-Za-z0-9._-]+$' -or $segment -in @('.', '..')) {
        throw "Segmento de caminho inválido: '$segment'."
    }
}

$relativeRemotePath = ($RemoteFolder, 'boxes', $osName, $version, $providerFolder, $boxFile.Name) -join '/'
$remoteBox = "${RemoteName}:$relativeRemotePath"
$checksum = (Get-FileHash -LiteralPath $boxFile.FullName -Algorithm SHA256).Hash.ToLowerInvariant()

if ([string]::IsNullOrWhiteSpace($PublicationPath)) {
    $PublicationPath = Join-Path $PSScriptRoot 'onedrive-publication.json'
}
else {
    $PublicationPath = [IO.Path]::GetFullPath($PublicationPath)
}
$shareUrl = $null
$reusePublishedFile = $false
if (Test-Path -LiteralPath $PublicationPath -PathType Leaf) {
    try {
        $previousPublication = Get-Content -LiteralPath $PublicationPath -Raw | ConvertFrom-Json
        if ($previousPublication.sha256 -eq $checksum -and $previousPublication.remote_path -eq $relativeRemotePath -and $previousPublication.url -match '^https://') {
            $shareUrl = [string]$previousPublication.url
            $reusePublishedFile = $true
        }
    }
    catch {
        Write-Verbose "Registro de publicação anterior não pôde ser reutilizado: $($_.Exception.Message)"
    }
}

if ($reusePublishedFile) {
    Write-Host "A box $($boxFile.Name) já está no OneDrive com o mesmo SHA-256; vou atualizar os metadados sem reenviar o arquivo." -ForegroundColor DarkGray
}
else {
    Write-Host "Enviando $($boxFile.Name) para $remoteBox..." -ForegroundColor Cyan
    & $rclone copyto $boxFile.FullName $remoteBox --progress
    if ($LASTEXITCODE -ne 0) {
        throw "Upload para o OneDrive falhou (código $LASTEXITCODE)."
    }

    Write-Host 'Criando link anônimo somente para visualização/download...' -ForegroundColor Cyan
    $linkOutput = @(& $rclone link $remoteBox --onedrive-link-scope anonymous --onedrive-link-type view 2>&1)
    if ($LASTEXITCODE -ne 0) {
        throw "Não foi possível criar o link público no OneDrive: $($linkOutput -join "`n")"
    }
    foreach ($line in $linkOutput) {
        if ([string] $line -match 'https://\S+') {
            $shareUrl = $Matches[0].TrimEnd('.', ',', ')')
        }
    }
    if (-not $shareUrl) {
        throw "rclone não retornou um link HTTPS: $($linkOutput -join "`n")"
    }
}
$downloadUrl = if ($shareUrl.Contains('?')) { $shareUrl + '&download=1' } else { $shareUrl + '?download=1' }
$boxName = $osName
$vagrantBoxName = "$CatalogNamespace/$boxName"
if (-not $Architecture) {
    $architectureMatch = [regex]::Match($boxFile.Name, '-(?<architecture>x86_64|aarch64|arm64|i386|x86)\.')
    if (-not $architectureMatch.Success) {
        throw "Não foi possível determinar a arquitetura pelo nome do arquivo. Informe -Architecture: $($boxFile.Name)"
    }
    $Architecture = $architectureMatch.Groups['architecture'].Value
}
$vagrantArchitecture = switch ($Architecture) {
    'x86_64' { 'amd64' }
    'aarch64' { 'arm64' }
    'arm64' { 'arm64' }
    'i386' { 'i386' }
    'x86' { 'i386' }
}
$escapedBoxName = ConvertTo-Json -InputObject $vagrantBoxName -Compress
$escapedDownloadUrl = ConvertTo-Json -InputObject $downloadUrl -Compress
if ([string]::IsNullOrWhiteSpace($VagrantfilePath)) {
    $exampleDirectory = Join-Path $PSScriptRoot 'onedrive-example'
    $VagrantfilePath = Join-Path $exampleDirectory 'Vagrantfile'
}
else {
    $VagrantfilePath = [IO.Path]::GetFullPath($VagrantfilePath)
    $exampleDirectory = Split-Path -Parent $VagrantfilePath
}
New-Item -ItemType Directory -Path $exampleDirectory -Force | Out-Null
if ([string]::IsNullOrWhiteSpace($CatalogPath)) {
    $CatalogPath = Join-Path $exampleDirectory 'metadata.json'
}
else {
    $CatalogPath = [IO.Path]::GetFullPath($CatalogPath)
}
$catalogDirectory = Split-Path -Parent $CatalogPath
New-Item -ItemType Directory -Path $catalogDirectory -Force | Out-Null
$catalog = [ordered]@{
    name = $vagrantBoxName
    description = "Vagrant box $boxName ($osName $version), provider $provider."
    versions = @(
        [ordered]@{
            version = $version
            providers = @(
                [ordered]@{
                    name = $provider
                    url = $downloadUrl
                    checksum_type = 'sha256'
                    checksum = $checksum
                    architecture = $vagrantArchitecture
                    default_architecture = $true
                }
            )
        }
    )
}
$catalogJson = $catalog | ConvertTo-Json -Depth 8
Set-Content -LiteralPath $CatalogPath -Value $catalogJson -Encoding UTF8
$remoteCatalogRelativePath = $relativeRemotePath.Substring(0, $relativeRemotePath.LastIndexOf('/')) + '/metadata.json'
$remoteCatalog = "${RemoteName}:$remoteCatalogRelativePath"
Write-Host "Enviando catálogo Vagrant compatível para $remoteCatalog..." -ForegroundColor Cyan
& $rclone copyto $CatalogPath $remoteCatalog
if ($LASTEXITCODE -ne 0) {
    throw "Upload do catálogo JSON falhou (código $LASTEXITCODE)."
}
$catalogLinkOutput = @(& $rclone link $remoteCatalog --onedrive-link-scope anonymous --onedrive-link-type view 2>&1)
if ($LASTEXITCODE -ne 0) {
    throw "Não foi possível criar o link público do catálogo: $($catalogLinkOutput -join "`n")"
}
$catalogUrl = $null
foreach ($line in $catalogLinkOutput) {
    if ([string] $line -match 'https://\S+') {
        $catalogUrl = $Matches[0].TrimEnd('.', ',', ')')
    }
}
if (-not $catalogUrl) {
    throw "rclone não retornou um link HTTPS para o catálogo: $($catalogLinkOutput -join "`n")"
}
$catalogDownloadUrl = if ($catalogUrl.Contains('?')) { $catalogUrl + '&download=1' } else { $catalogUrl + '?download=1' }
$cookieJar = 'File.join(__dir__, "onedrive.cookies")'
$vagrantfile = @"
Vagrant.configure("2") do |config|
  config.vm.box = $escapedBoxName
  config.vm.box_version = "$version"
  config.vm.box_url = $escapedDownloadUrl
  config.vm.box_download_checksum = "$checksum"
  config.vm.box_download_checksum_type = "sha256"
  config.vm.box_download_options = {
    "user-agent" => "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36",
    "cookie-jar" => $cookieJar,
    "cookie" => $cookieJar
  }
  config.vm.box_check_update = false
  config.vm.provider "$provider" do |vm|
    # Configure provider-specific settings here.
  end
end
"@
Set-Content -LiteralPath $VagrantfilePath -Value $vagrantfile -Encoding UTF8

$publication = [pscustomobject] @{
    name             = $boxFile.BaseName
    vagrant_box      = $vagrantBoxName
    provider         = $provider
    version          = $version
    file             = $boxFile.Name
    size             = $boxFile.Length
    sha256           = $checksum
    url              = $shareUrl
    download_url     = $downloadUrl
    catalog_name     = $vagrantBoxName
    catalog_url      = $catalogDownloadUrl
    catalog_path     = $remoteCatalogRelativePath
    metadata_path    = $CatalogPath
    remote_path      = $relativeRemotePath
    local_path       = $boxFile.FullName
    vagrantfile_path = $vagrantfilePath
    published        = (Get-Date).ToUniversalTime().ToString('o')
}
$publication | ConvertTo-Json | Set-Content -LiteralPath $PublicationPath -Encoding UTF8

# Keep the static portal projection in sync with each successful provider
# publication. GitHub Pages will show it after this catalog change is pushed.
$portalCatalogPath = Join-Path $PSScriptRoot '..\portal\src\data\catalog.json'
if (Test-Path -LiteralPath $portalCatalogPath -PathType Leaf) {
    $portalCatalog = Get-Content -LiteralPath $portalCatalogPath -Raw | ConvertFrom-Json
    $portalOsLabels = @{
        almalinux = 'AlmaLinux'; amazonlinux = 'Amazon Linux'; centos = 'CentOS Stream'; debian = 'Debian'
        fedora = 'Fedora'; freebsd = 'FreeBSD'; macos = 'macOS'; opensuse = 'openSUSE'; oraclelinux = 'Oracle Linux'
        rhel = 'Red Hat Enterprise Linux'; rockylinux = 'Rocky Linux'; sles = 'SUSE Linux Enterprise'; solaris = 'Solaris'
        ubuntu = 'Ubuntu'; windows = 'Windows'
    }
    $portalOsName = $portalOsLabels[$osName]
    if (-not $portalOsName) { $portalOsName = (Get-Culture).TextInfo.ToTitleCase($osName) }
    $portalVersion = if ($osName -in @('debian', 'almalinux', 'centos', 'oraclelinux', 'rhel', 'rockylinux', 'sles')) { $version.Split('.')[0] } else { $version }
    $portalArchitecture = $vagrantArchitecture
    $portalSlug = "$osName-$portalVersion".ToLowerInvariant()
    if ($portalArchitecture -ne 'amd64') { $portalSlug += "-$portalArchitecture" }
    $portalBox = @($portalCatalog.boxes | Where-Object { $_.slug -eq $portalSlug -and $_.namespace -eq $CatalogNamespace }) | Select-Object -First 1
    if (-not $portalBox) {
        $portalTags = @($portalOsName, 'Base', $portalArchitecture)
        if ($osName -notin @('freebsd', 'macos', 'solaris', 'windows')) { $portalTags += 'Linux' }
        $portalBox = [pscustomobject][ordered]@{
            slug = $portalSlug; namespace = $CatalogNamespace; name = $portalSlug
            title = "$portalOsName $portalVersion"; subtitle = $portalArchitecture
            description = "Box $portalOsName $portalVersion para Vagrant."
            os = $portalOsName; version = $version; architecture = $portalArchitecture
            tags = $portalTags; featured = $false; providers = @()
        }
        $portalCatalog.boxes = @($portalCatalog.boxes) + @($portalBox)
    }
    $portalBox.version = $version
    $portalBox.architecture = $portalArchitecture
    $providerLabel = switch ($provider) {
        'virtualbox' { 'VirtualBox' }
        'vmware_desktop' { 'VMware Workstation' }
        'parallels' { 'Parallels Desktop' }
        'utm' { 'UTM' }
        'qemu' { 'QEMU' }
        'hyperv' { 'Hyper-V' }
    }
    $portalProvider = [pscustomobject][ordered]@{
        name = $provider; label = $providerLabel; downloadUrl = $downloadUrl
        checksumType = 'sha256'; checksum = $checksum; sizeBytes = $boxFile.Length; file = $boxFile.Name
    }
    $portalProviders = @($portalBox.providers | Where-Object { $_.name -ne $provider }) + @($portalProvider)
    $portalBox.providers = @($portalProviders | Sort-Object name)
    $portalCatalog.updatedAt = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    $portalCatalog | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath $portalCatalogPath -Encoding utf8NoBOM
    Write-Host "Catálogo local do portal atualizado: $portalCatalogPath" -ForegroundColor Green
}
else {
    Write-Warning "Catálogo do portal não encontrado; os metadados OneDrive foram publicados, mas o portal não foi sincronizado: $portalCatalogPath"
}

Write-Host ''
Write-Host 'Publicação concluída.' -ForegroundColor Green
Write-Host "Vagrant box name: $vagrantBoxName"
Write-Host "URL pública: $shareUrl" -ForegroundColor Yellow
Write-Host "SHA-256: $checksum"
Write-Host "Vagrantfile de exemplo: $vagrantfilePath"
Write-Host "Detalhes locais: $publicationPath"
Write-Host "Catálogo compatível com Vagrant: $CatalogPath"
Write-Host "URL pública do catálogo: $catalogDownloadUrl" -ForegroundColor Yellow
Write-Host 'Para iniciar a box usando o link do OneDrive:' -ForegroundColor Cyan
Write-Host "  cd `"$exampleDirectory`"; vagrant up --provider=$provider"
Write-Host 'Para validar download anônimo dentro de uma VM:' -ForegroundColor Cyan
Write-Host "  ./test-onedrive-download.ps1 -PublicationFile `"$publicationPath`""

