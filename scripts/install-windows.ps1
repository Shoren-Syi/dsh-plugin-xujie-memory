#requires -Version 7.2
<# Local installer for a Windows offline release. Does not stop DSH or edit secrets. #>
[CmdletBinding()]
param(
  [ValidatePattern('^[a-zA-Z0-9][a-zA-Z0-9_.-]*$')]
  [string]$ProfileName = 'desktop',
  [string]$DshHome = $(if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.dsh' }),
  [string]$DataDir = (Join-Path $env:USERPROFILE '.hippo'),
  [string]$DshApp = (Join-Path $env:LOCALAPPDATA 'Programs/DeepSeek Harness'),
  [string]$PythonExe,
  [string]$Archive = (Join-Path $PSScriptRoot 'dsh-plugin-xujie-memory-2.0.0.tgz')
)
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw '此离线包只适用于 Windows x64。' }
$DshHome = [IO.Path]::GetFullPath($DshHome)
$DataDir = [IO.Path]::GetFullPath($DataDir)
$Archive = [IO.Path]::GetFullPath($Archive)
$desktop = Join-Path $DshApp 'DeepSeek Harness.exe'
$cli = Join-Path $DshApp 'resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js'
if (-not $PythonExe) { $PythonExe = Join-Path $DshHome 'dsh-runtimes/dsh-primary-runtime/dependencies/python/python.exe' }
if (-not (Test-Path -LiteralPath $desktop -PathType Leaf)) { throw '找不到 DeepSeek Harness 桌面端，请先安装桌面端。' }
if (-not (Test-Path -LiteralPath $PythonExe -PathType Leaf)) { throw '请先打开一次 DSH，或用 -PythonExe 指定 64 位 Python 3.12。' }
if (-not (Test-Path -LiteralPath "$Archive.sha256")) { throw '缺少校验文件，请先完整解压安装包。' }
$expected = (Get-Content -LiteralPath "$Archive.sha256" -Raw).Trim()
if ($expected -notmatch '^[a-f0-9]{64}$' -or (Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash -ne $expected) {
  throw '安装包校验失败，请重新解压。'
}
$profileDir = Join-Path $DshHome "profiles/$ProfileName"
$versions = Join-Path $DataDir 'packages'
$target = Join-Path $versions ("dsh-plugin-xujie-memory-2.0.0-" + $expected.Substring(0,12) + ".tgz")
$backup = Join-Path $DataDir ('upgrade-backups/' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
$beforeHome = $env:DSH_HOME
$beforeElectron = $env:ELECTRON_RUN_AS_NODE
try {
  Write-Host '正在准备中文模型并备份已有数据库。' -ForegroundColor Cyan
  & $PythonExe -I -S (Join-Path $PSScriptRoot 'prepare-windows.py') $Archive $DataDir $backup
  if ($LASTEXITCODE) { throw '本地组件或备份校验失败，尚未更改 DSH 插件。' }
  foreach ($filename in @('package.json','pnpm-lock.yaml','pnpm-workspace.yaml','cordis.patch.yml')) {
    $src = Join-Path $profileDir $filename
    if (Test-Path -LiteralPath $src -PathType Leaf) { Copy-Item -LiteralPath $src -Destination (Join-Path $backup $filename) }
  }
  [IO.Directory]::CreateDirectory($versions) | Out-Null
  if (-not (Test-Path -LiteralPath $target)) { Copy-Item -LiteralPath $Archive -Destination $target }
  if ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash -ne $expected) { throw '本机缓存文件不完整，安装已停止。' }
  Write-Host "正在离线安装到 DSH 的 $ProfileName 配置。" -ForegroundColor Cyan
  $env:DSH_HOME = $DshHome
  $env:ELECTRON_RUN_AS_NODE = '1'
  & $desktop --expose-internals $cli plugin --profile $ProfileName add $target --offline --ignore-scripts 2>&1 | Out-Host
  if ($LASTEXITCODE) { throw "DSH 安装未完成。升级前备份在 $backup" }
  $manifest = Get-Content -LiteralPath (Join-Path $profileDir 'package.json') -Raw | ConvertFrom-Json
  $installed = Get-Content -LiteralPath (Join-Path $profileDir 'node_modules/dsh-plugin-xujie-memory/package.json') -Raw | ConvertFrom-Json
  if ($installed.version -ne '2.0.0' -or $manifest.dsh.profile.bundles -notcontains 'dsh-plugin-xujie-memory') {
    throw "DSH 未启用预期版本。升级前备份在 $backup"
  }
  Write-Host '叙界记忆 2.0.0 已安装。请完全退出并重新打开 DSH，直接聊天即可。' -ForegroundColor Green
  Write-Host "备份目录  $backup"
  Write-Host '默认不调用付费抽取模型。请保留 .hippo/packages 下的插件包。'
} finally {
  $env:DSH_HOME = $beforeHome
  $env:ELECTRON_RUN_AS_NODE = $beforeElectron
}
