#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "请先安装 Node.js 20 及以上版本：https://nodejs.org/" >&2
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "当前 Node.js 版本 $(node -v) 偏低，请升级至 Node.js 20+。" >&2
  exit 1
fi

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
elif [ ! -f .env ]; then
  cp .env.example .env
  echo "已生成 .env 模板，如需启用 AI 对话请在 .env 中填入 DEEPSEEK_TOOLS_API_KEY。"
fi

echo "正在校验核心排布与计价引擎..."
node tools/selftest.js >/dev/null

PORT="${PORT:-3054}"
HOST="${HOST:-127.0.0.1}"
export PORT HOST
echo "服务启动中：http://${HOST}:${PORT}"
echo "健康检查：  http://${HOST}:${PORT}/api/health"
exec node service/index.mjs
