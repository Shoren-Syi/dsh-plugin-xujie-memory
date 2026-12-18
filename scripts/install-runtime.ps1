<#
.SYNOPSIS
  为 dsh-plugin-xujie-memory 安装上游 hippo-proxy 内核或拉取 Release 运行时包。
#>
param(
  [string]$Tag = "v1.1.19",
  [string]$PythonExe = "python"
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path $PSScriptRoot -Parent

Write-Host "1. 安装上游 hippo-proxy 内核..." -ForegroundColor Cyan
& $PythonExe -m pip install --upgrade "hippo-proxy @ git+https://github.com/Shoren-Syi/hippo-proxy.git@main"

Write-Host "`n2. 如需 Windows x64 便携运行时，请从 GitHub Release 下载并解压到 runtime/win32-x64/:" -ForegroundColor Cyan
Write-Host "   gh release download $Tag --repo Shoren-Syi/dsh-plugin-xujie-memory --dir `"$RepoRoot\runtime`""
