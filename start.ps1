$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error "请先安装 Node.js 20 及以上版本：https://nodejs.org/"
  exit 1
}

if (-not (Test-Path ".env")) {
  Copy-Item ".env.example" ".env"
  Write-Host "已生成 .env 模板，如需启用 AI 对话请在 .env 中填入 DEEPSEEK_TOOLS_API_KEY。"
}

Get-Content ".env" | ForEach-Object {
  if ($_ -match "^\s*([^#=]+?)\s*=\s*(.*)\s*$") {
    [Environment]::SetEnvironmentVariable($matches[1], $matches[2], "Process")
  }
}

Write-Host "正在校验核心排布与计价引擎..."
node tools/selftest.js | Out-Null

if (-not $env:PORT) { $env:PORT = "3054" }
if (-not $env:HOST) { $env:HOST = "127.0.0.1" }
Write-Host "服务启动中：http://$($env:HOST):$($env:PORT)"
Write-Host "健康检查：  http://$($env:HOST):$($env:PORT)/api/health"
node service/index.mjs
