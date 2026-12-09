[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
    throw 'Node.js 20 ou superior não foi encontrado. Instale Node.js e tente novamente.'
}

& $node.Source (Join-Path $PSScriptRoot 'server.mjs')
exit $LASTEXITCODE
